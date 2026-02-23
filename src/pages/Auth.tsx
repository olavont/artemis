import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { CapacitorHttp } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Shield, Key, Loader2, User, Lock } from "lucide-react";
import logoColor from "@/assets/logoColor.svg";
import {
  KEYCLOAK_BASE_URL,
  KEYCLOAK_CLIENT_ID,
  KEYCLOAK_REALM,
} from "@/config/keycloakPublic";
import { getKeycloakUserId } from "@/hooks/useProxyData";

// Helper to make HTTP requests that works in both web and native
async function httpPost(url: string, headers: Record<string, string>, data: string) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.post({ url, headers, data });
    return { status: response.status, data: response.data };
  } else {
    const response = await fetch(url, { method: "POST", headers, body: data });
    const responseData = await response.json().catch(() => ({}));
    return { status: response.status, data: responseData };
  }
}

async function httpGet(url: string, headers: Record<string, string>) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, headers });
    return { status: response.status, data: response.data };
  } else {
    const response = await fetch(url, { method: "GET", headers });
    const responseData = await response.json().catch(() => ({}));
    return { status: response.status, data: responseData };
  }
}

export default function Auth() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [client, setClient] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    // Check if already logged in locally
    const checkSession = async () => {
      // Only consider Keycloak logged-in if payload contains a usable identifier.
      if (getKeycloakUserId()) {
        navigate("/");
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        navigate("/");
      }
    };
    checkSession();
  }, [navigate]);

  const handleDisplayError = (title: string, message: string) => {
    toast({
      variant: "destructive",
      title,
      description: message,
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password || !client) {
      handleDisplayError("Campos obrigatórios", "Por favor, preencha cliente, usuário e senha.");
      return;
    }

    setIsLoading(true);

    try {
      // 0. Fetch Client Configuration from S3 via Edge Function
      console.log(`Fetching config for client: ${client}`);
      const { data: configData, error: configError } = await supabase.functions.invoke('get-client-config', {
        body: { client }
      });

      if (configError || !configData || configData.error) {
        console.error("Config fetch error:", configError || configData?.error);
        throw new Error(`Erro ao buscar configuração do cliente. Verifique o ID do cliente.`);
      }

      // Extract config with fallbacks to public constants if keys are missing (though S3 should be the source of truth)
      // Note: We strip trailing slashes to be safe
      const stripSlash = (url: string) => url.endsWith('/') ? url.slice(0, -1) : url;

      const keycloakUrl = stripSlash(configData.VITE_KEYCLOAK_BASE_URL || KEYCLOAK_BASE_URL);
      const keycloakRealm = configData.VITE_KEYCLOAK_REALM || KEYCLOAK_REALM;
      const keycloakClientId = configData.VITE_KEYCLOAK_CLIENT_ID || KEYCLOAK_CLIENT_ID;

      let defaultUranusUrl = "https://gateway.des.aureaphygital.com.br/uranus";
      // Infer production URL if Keycloak is production (SAAS2)
      if (keycloakUrl.includes("prd-saas2") || keycloakRealm.includes("saas2")) {
        defaultUranusUrl = "https://gateway.prd-saas2.aureaphigital.com.br/uranus";
      }

      const uranusApiUrl = stripSlash(configData.VITE_URANUS_API_URL || defaultUranusUrl);
      const masterTenant = configData.VITE_URANUS_MASTER_TENANT || "des-aureaphigital";

      console.log('Using Config:', { keycloakUrl, keycloakRealm, keycloakClientId, masterTenant });

      // 1. Authenticate via Server-Side Proxy (Edge Function)
      // We send credentials + config to uranus-login, which will:
      // a) Authenticate against Keycloak (bypassing CORS)
      // b) Verify with Uranus
      // c) Mint a Supabase Session

      const { data: loginData, error: loginError } = await supabase.functions.invoke('uranus-login', {
        body: {
          username: username,
          password: password,
          keycloakConfig: {
            url: keycloakUrl,
            realm: keycloakRealm,
            clientId: keycloakClientId
          },
          uranusApiUrl,
          masterTenant
        }
      });

      if (loginError || !loginData || !loginData.token) {
        console.error("Uranus Login Error:", loginError, loginData);
        throw new Error(loginData?.error || loginError?.message || "Falha no login do Sistema (Uranus/Supabase)");
      }

      console.log("Uranus/Supabase Login Success:", loginData);

      // Shim variables for compatibility with existing logic
      // Shim variables for compatibility with existing logic
      const userInfo = { ...loginData.user, sub: loginData.user.id, preferred_username: username };
      const tokenData = {
        token: loginData.keycloak_token, // Used by useProxyData
        access_token: loginData.keycloak_token, // Standard name
        refresh_token: ""
      };

      // 4. Set Supabase Session
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: loginData.token,
        refresh_token: tokenData.refresh_token || '', // We use KC refresh token as placeholder or empty if logic differs
      });

      if (sessionError) {
        console.warn("Supabase session set warning:", sessionError);
        // We warn but proceed if we have the token
      }

      // 5. Persist Local Data (Maintain compatibility with existing app logic)

      // Map profile from uranus-login response to app roles ('agente', 'gestor', 'admin')
      // uranus-login returns 'admin', 'gestor', 'AGENTE' etc based on alias
      const rawProfile = String(loginData.profile || "agente").toLowerCase();
      let appRole = "agente";
      if (rawProfile.includes("admin")) appRole = "admin";
      else if (rawProfile.includes("gestor") || rawProfile.includes("super")) appRole = "gestor";

      const userTenant = loginData.user?.tenant || loginData.user?.attributes?.tenant?.[0];

      // Store Keycloak info for useProxyData hooks
      localStorage.setItem("keycloak_user", JSON.stringify(userInfo));
      localStorage.setItem("keycloak_tokens", JSON.stringify(tokenData));

      // Store Tenant
      if (userTenant) {
        localStorage.setItem("user_tenant", userTenant);
      }

      // Store Config (Optional, for other components)
      localStorage.setItem("client_config", JSON.stringify(configData));

      toast({
        title: "Login realizado com sucesso!",
        description: `Bem-vindo, ${userInfo.name || username}! (${appRole})`,
      });

      navigate("/");
    } catch (error: any) {
      console.error("Login error:", error);
      handleDisplayError(
        "Erro ao entrar",
        `Detalhes: ${error.message || JSON.stringify(error)}`
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-secondary via-accent to-accent-light p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center bg-white/95 rounded-2xl p-6 mb-4">
            <img src={logoColor} alt="ARTEMIS" className="h-16 w-auto" />
          </div>
          <p className="text-white/95 text-lg font-medium">Gestão de Viaturas Operacionais</p>
        </div>

        <Card>
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-2">
              <Shield className="w-5 h-5 text-secondary" />
              Acesso ao Sistema
            </CardTitle>
            <CardDescription>
              Entre com suas credenciais Uranus
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="username">Usuário</Label>
                <div className="relative">
                  <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="username"
                    placeholder="Digite seu usuário..."
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="client">Cliente</Label>
                <div className="relative">
                  <Shield className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="client"
                    placeholder="Digite o código do cliente..."
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Senha</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    placeholder="Digite sua senha..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <Button
                className="w-full bg-secondary hover:bg-secondary/90 text-secondary-foreground h-12 text-base"
                type="submit"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  <>
                    <Key className="mr-2 h-5 w-5" />
                    Entrar
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}