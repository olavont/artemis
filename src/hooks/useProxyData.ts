import { supabase } from "@/integrations/supabase/client";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config/supabasePublic";

export function isKeycloakUser(): boolean {
  // Only treat as Keycloak session if we actually have a usable identifier.
  // This prevents the app from entering a "Keycloak mode" with an empty/invalid payload (e.g. "{}").
  const id = getKeycloakUserId();
  console.log("[useProxyData] isKeycloakUser check:", !!id);
  return !!id;
}

export function getKeycloakUserId(): string | null {
  const keycloakUser = localStorage.getItem("keycloak_user");
  if (keycloakUser) {
    try {
      const userData = JSON.parse(keycloakUser);
      console.log("[useProxyData] Keycloak user data:", userData);
      // Some environments store the Keycloak subject under `sub`, others may persist it as `id`
      // (historical/legacy localStorage format). Support both.
      const id = userData?.sub || userData?.id || null;

      // If payload is present but doesn't contain an identifier, it's an invalid session.
      // Clean it up so the app can fall back to Supabase auth (or force a fresh Keycloak login).
      if (!id) {
        console.warn("[useProxyData] Invalid keycloak_user payload (missing sub/id). Cleaning up local session.");
        localStorage.removeItem("keycloak_user");
        localStorage.removeItem("keycloak_tokens");
        localStorage.removeItem("user_tenant");
      }

      return id;
    } catch (e) {
      console.error("[useProxyData] Error parsing keycloak_user:", e);
      // Corrupted value: cleanup to avoid getting stuck in Keycloak mode.
      localStorage.removeItem("keycloak_user");
      localStorage.removeItem("keycloak_tokens");
      localStorage.removeItem("user_tenant");
      return null;
    }
  }
  return null;
}

export async function getCurrentUserId(): Promise<string | null> {
  // Check Keycloak first
  const keycloakUserId = getKeycloakUserId();
  if (keycloakUserId) {
    console.log("[useProxyData] Using Keycloak userId:", keycloakUserId);
    return keycloakUserId;
  }

  // Otherwise check Supabase
  const { data: { user } } = await supabase.auth.getUser();
  console.log("[useProxyData] Using Supabase userId:", user?.id);
  return user?.id || null;
}

interface ProxyResponse<T> {
  data: T | null;
  error: Error | null;
}

export async function proxyFetch<T>(
  action: string,
  params?: Record<string, any>
): Promise<ProxyResponse<T>> {
  const userId = await getCurrentUserId();

  const keycloakId = getKeycloakUserId();
  const keycloak = !!keycloakId;

  console.log("[useProxyData] proxyFetch called:", { action, userId, isKeycloak: keycloak });

  if (!userId) {
    console.error("[useProxyData] No userId found");
    return { data: null, error: new Error("User not authenticated") };
  }

  // If Keycloak user, use proxy function
  if (keycloak) {
    try {
      const functionUrl = `${SUPABASE_URL}/functions/v1/proxy-data`;

      console.log("[useProxyData] Calling proxy-data:", { functionUrl, action, userId });

      let payload = { action, userId, params };

      // Add access_token and config if available
      const tokensStr = localStorage.getItem("keycloak_tokens");
      const configStr = localStorage.getItem("client_config");

      let additionalParams = {};

      if (tokensStr) {
        try {
          const tokens = JSON.parse(tokensStr);
          if (tokens.token) {
            additionalParams = { ...additionalParams, access_token: tokens.token };
          }
        } catch (e) {
          console.error("[useProxyData] Failed to parse keycloak_tokens:", e);
        }
      }

      if (configStr) {
        try {
          const config = JSON.parse(configStr);
          if (config.VITE_URANUS_API_URL) {
            // Remove trailing slash just in case
            const cleanUrl = config.VITE_URANUS_API_URL.replace(/\/$/, "");
            additionalParams = { ...additionalParams, uranusApiUrl: cleanUrl };
          }
          if (config.VITE_URANUS_MASTER_TENANT) {
            additionalParams = { ...additionalParams, master_tenant: config.VITE_URANUS_MASTER_TENANT };
          }
        } catch (e) {
          console.error("[useProxyData] Failed to parse client_config:", e);
        }
      }

      if (Object.keys(additionalParams).length > 0) {
        payload = {
          ...payload,
          params: {
            ...params,
            ...additionalParams
          }
        };
      }

      const response = await fetch(functionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
          "apikey": SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify(payload),
      });

      const responseData = await response.json();
      console.log("[useProxyData] Proxy response:", responseData);

      if (!response.ok) {
        return {
          data: null,
          error: new Error(responseData.error || `Error ${response.status}: ${JSON.stringify(responseData)}`)
        };
      }

      if (!responseData.success) {
        return { data: null, error: new Error(responseData.error || "Unknown error") };
      }

      return { data: responseData.data, error: null };
    } catch (err) {
      console.error("[useProxyData] Proxy error:", err);
      return { data: null, error: err as Error };
    }
  }

  // For Supabase users, return null to indicate direct query should be used
  return { data: null, error: new Error("USE_DIRECT_QUERY") };
}
