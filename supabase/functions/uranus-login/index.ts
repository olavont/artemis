import { createClient } from 'npm:@supabase/supabase-js@2'
import * as jose from 'npm:jose@5.2.0'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const body = await req.json()
        let { accessToken, uranusApiUrl, masterTenant, username, password, keycloakConfig } = body;

        // MODE 1: Credentials provided -> Login to Keycloak first
        if (username && password && keycloakConfig) {
            console.log(`Logging in via Keycloak Proxy: ${keycloakConfig.url} realm=${keycloakConfig.realm}`);
            const params = new URLSearchParams();
            params.append('client_id', keycloakConfig.clientId);
            params.append('grant_type', 'password');
            params.append('username', username);
            params.append('password', password);
            params.append('scope', 'openid profile email');

            const tokenRes = await fetch(`${keycloakConfig.url}/realms/${keycloakConfig.realm}/protocol/openid-connect/token`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: params
            });

            if (!tokenRes.ok) {
                const errText = await tokenRes.text();
                console.error("Keycloak Error:", errText);
                throw new Error("Falha na autenticação (Keycloak): Verifique usuário e senha.");
            }

            const tokenData = await tokenRes.json();
            accessToken = tokenData.access_token;
            // Store refresh token to return it later if needed? For now just use access token.
        }

        if (!accessToken) throw new Error("Missing access token or credentials")

        const URANUS_API_URL = uranusApiUrl || "https://gateway.des.aureaphygital.com.br/uranus";
        const MASTER_TENANT = masterTenant || "des-aureaphigital";

        // Decode (unverified) to get username
        const claims = jose.decodeJwt(accessToken);
        const tokenUsername = claims.preferred_username || claims.email;

        if (!username) throw new Error("Could not extract username from token");

        // Verify with Uranus
        const uranusRes = await fetch(`${URANUS_API_URL}/users/${username}`, {
            method: 'GET',
            headers: {
                "Authorization": `Bearer ${accessToken}`,
                "X-Tenant": MASTER_TENANT,
                "Content-Type": "application/json"
            }
        });

        if (!uranusRes.ok) {
            const resText = await uranusRes.text();
            throw new Error(`Failed to fetch Uranus profile: ${uranusRes.status} ${uranusRes.statusText} | URL: ${URANUS_API_URL} | Tenant: ${MASTER_TENANT} | Response: ${resText}`);
        }

        const uranusJson = await uranusRes.json();
        const userData = uranusJson.data || uranusJson; // Support both wrapped and direct responses

        console.log("FULL URANUS USER DATA:", JSON.stringify(userData, null, 2));

        if (!userData) {
            throw new Error("User data not found in Uranus response");
        }

        // Determine Profile
        const groups = userData.groups || [];
        const aliases: string[] = groups.map((g: any) => g.alias || '');
        let profile = 'agente';

        const hasAdminRole = aliases.some(a => {
            const words = a.toLowerCase().split(/[_\-\s]+/);
            return words.some(w => ['administrador', 'admin', 'adm'].includes(w));
        });

        const hasGestorRole = aliases.some(a => {
            const words = a.toLowerCase().split(/[_\-\s]+/);
            return words.some(w => ['supervisor', 'super', 'coord', 'coordenador', 'gestor'].includes(w));
        });

        if (hasAdminRole) {
            profile = 'admin';
        } else if (hasGestorRole) {
            profile = 'gestor';
        }

        if (!userData.active) throw new Error("User is not active");

        // FIX: Extract Tenant like in Frontend
        let tenantId = userData.tenant;
        if (!tenantId && userData.attributes && userData.attributes.tenant && userData.attributes.tenant[0]) {
            tenantId = userData.attributes.tenant[0];
        }

        // Upsert User
        const supabaseAdmin = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        )

        // CRITICAL: Ensure user exists in auth.users for setSession to work
        try {
            const { data: { user: existingUser }, error: findError } = await supabaseAdmin.auth.admin.getUserById(userData.id);

            if (!existingUser) {
                const baseEmail = userData.email || `${username}@uranus.placeholder`;
                let errorResult;

                // Try 1: Standard Email
                const try1 = await supabaseAdmin.auth.admin.createUser({
                    id: userData.id,
                    email: baseEmail,
                    email_confirm: true,
                    user_metadata: { source: 'uranus', name: userData.name }
                });

                errorResult = try1.error;

                // Try 2: Alias Email if collision (Multi-tenant user with different IDs in Uranus)
                if (errorResult && errorResult.message?.toLowerCase().includes("registered")) {
                    console.log(`Email conflict for ${baseEmail}. Retrying with tenant alias.`);
                    const [local, domain] = baseEmail.split('@');
                    const safeTenant = (tenantId || 'secondary').replace(/[^a-z0-9]/gi, '-');
                    const aliasEmail = `${local}+${safeTenant}@${(domain || 'uranus.placeholder')}`;

                    const try2 = await supabaseAdmin.auth.admin.createUser({
                        id: userData.id,
                        email: aliasEmail,
                        email_confirm: true,
                        user_metadata: { source: 'uranus', name: userData.name, full_name: userData.name, original_email: baseEmail }
                    });

                    errorResult = try2.error;
                }

                if (errorResult) throw new Error(`Failed to create auth user: ${errorResult.message}`);
            }
        } catch (authErr: any) {
            throw new Error(`Auth Sync Error: ${authErr.message}`);
        }

        // Resolve Name
        const resolvedName = userData.name ||
            userData.full_name ||
            userData.fullName ||
            (userData.given_name ? `${userData.given_name} ${userData.family_name || ''}`.trim() : null) ||
            username;

        // Resolve Matricula
        const matricula = userData.registration_number ||
            userData.matricula ||
            userData.attributes?.matricula?.[0] ||
            userData.attributes?.Matricula?.[0] ||
            null;

        // Update full_name and other profile data
        const { error: profileError } = await supabaseAdmin
            .from('profiles')
            .upsert({
                id: userData.id,
                nome: resolvedName,
                full_name: resolvedName, // Use the best resolved name
                matricula: matricula,
                perfil: profile, // Sync role from Uranus/Keycloak
                tenant: tenantId, // Sync tenant
                ativo: true,
                updated_at: new Date().toISOString()
            }, { onConflict: 'id' });

        if (profileError) {
            console.error("Profile sync error:", profileError);
            // Don't fail login if profile sync fails, just log it.
        }
        // Auth.tsx syncs to 'profile' via proxy-data.

        // Mint Custom Token
        const jwtSecret = Deno.env.get('SUPABASE_JWT_SECRET') || Deno.env.get('JWT_SECRET');
        if (!jwtSecret) throw new Error("Server configuration error: Missing JWT Secret");

        const secret = new TextEncoder().encode(jwtSecret);
        const jwt = await new jose.SignJWT({
            role: 'authenticated',
            app_metadata: {
                provider: 'uranus',
                tenant_id: tenantId,
                profile: profile
            },
            user_metadata: {
                name: resolvedName, // Use resolved name
                tenant: tenantId,
                nome: resolvedName, // specific to Artemis
                full_name: resolvedName
            }
        })
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(userData.id)
            .setAudience('authenticated')
            .setIssuedAt()
            .setExpirationTime('1h')
            .sign(secret);

        return new Response(JSON.stringify({
            token: jwt,
            keycloak_token: accessToken, // Return Keycloak Token for client usage (e.g. proxy-data)
            user: { ...userData, name: resolvedName, full_name: resolvedName, matricula }, // update payload
            profile,
            debug: { profileError, resolvedName, tenantId, matricula, attributes: userData.attributes } // Add debug info
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })

    } catch (err: any) {
        console.error("Error:", err);
        return new Response(JSON.stringify({ error: err.message, stack: err.stack }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }
})
