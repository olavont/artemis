
const KEYCLOAK_BASE_URL = "https://account.prd-saas2.aureaphigital.com:8443";
const REALM = "saas2-detranpa";
const CLIENT_ID = "app_artemis";
const USERNAME = "olavo.neto";
const PASSWORD = "helios123";
const URANUS_API_URL = "https://gateway.prd-saas2.aureaphygital.com.br/uranus";
const MASTER_TENANT = "saas2-detranpa";

async function test() {
    console.log("1. Authenticating with Keycloak...");
    const params = new URLSearchParams();
    params.append('client_id', CLIENT_ID);
    params.append('grant_type', 'password');
    params.append('username', USERNAME);
    params.append('password', PASSWORD);
    params.append('scope', 'openid profile email');

    try {
        // Node 18+ has native fetch
        const tokenRes = await fetch(`${KEYCLOAK_BASE_URL}/realms/${REALM}/protocol/openid-connect/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params
        });

        if (!tokenRes.ok) {
            // Handling self-signed cert issues if any, though Node might reject strict SSL
            // For dev environment we might need NODE_TLS_REJECT_UNAUTHORIZED=0
            console.error("Keycloak Error:", await tokenRes.text());
            return;
        }

        const tokenData = await tokenRes.json();
        const accessToken = tokenData.access_token;
        console.log("Access Token received.");

        console.log("2. Fetching Uranus Profile...");
        const uranusRes = await fetch(`${URANUS_API_URL}/users/${USERNAME}`, {
            method: 'GET',
            headers: {
                "Authorization": `Bearer ${accessToken}`,
                "X-Tenant": MASTER_TENANT,
                "Content-Type": "application/json"
            }
        });

        if (!uranusRes.ok) {
            console.error("Uranus Error:", await uranusRes.text());
            return;
        }

        const uranusJson = await uranusRes.json();
        console.log(JSON.stringify(uranusJson, null, 2));

    } catch (error) {
        console.error("Error:", error);
    }
}

test();
