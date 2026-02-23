// scripts/test-login.js
const SUPABASE_URL = "https://scvjvglrzriqkirpotxq.supabase.co";
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/uranus-login`;

// Configuration for 'detranpa' (Found from Logs)
const CLIENT_CONFIG = {
    url: 'https://account.prd-saas2.aureaphigital.com:8443',
    realm: 'saas2-detranpa',
    clientId: 'app_artemis'
};

const MASTER_TENANT = 'saas2-detranpa';
const URANUS_API_URL = 'https://gateway.prd-saas2.aureaphigital.com.br/uranus'; // Manually fixed URL

async function testLogin(username, password) {
    if (!username || !password) {
        console.error("Usage: node scripts/test-login.js <username> <password>");
        process.exit(1);
    }

    console.log(`Testing Login for ${username}...`);
    console.log(`Target: ${FUNCTION_URL}`);

    try {
        const response = await fetch(FUNCTION_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: username,
                password: password,
                keycloakConfig: CLIENT_CONFIG,
                uranusApiUrl: URANUS_API_URL,
                masterTenant: MASTER_TENANT
            })
        });

        const data = await response.json();

        if (response.ok && !data.error) {
            console.log("\n✅ Login SUCCESS!");
            console.log("Token:", data.token ? (data.token.substring(0, 20) + "...") : "No Token");
            console.log("Profile:", data.profile);
            console.log("User:", data.user ? data.user.name : "No Name");
        } else {
            console.error("\n❌ Login FAILED");
            console.error("Error:", data.error || data);
            if (data.stack) console.error("Stack:", data.stack);
        }

    } catch (e) {
        console.error("\n❌ Request Failed:", e.message);
    }
}

const args = process.argv.slice(2);
testLogin(args[0], args[1]);
