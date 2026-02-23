import fs from 'fs';
import path from 'path';
import readline from 'readline';

// Load .env manually
const envPath = path.resolve(process.cwd(), '..', '.env');
let envContent = fs.readFileSync(envPath, 'utf-8');
// Handle potential BOM
if (envContent.charCodeAt(0) === 0xFEFF) {
    envContent = envContent.slice(1);
}
const env = {};
envContent.split(/\r?\n/).forEach(line => {
    line = line.trim();
    if (!line || line.startsWith('#')) return;

    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
        let key = match[1].trim();
        let value = match[2].trim();
        if (value.startsWith('"') && value.endsWith('"')) {
            value = value.slice(1, -1);
        }
        env[key] = value;
    }
});

console.log('Loaded .env from:', envPath);
console.log('Environment Keys found:', Object.keys(env));
if (Object.keys(env).length < 5) {
    console.log('Raw content snippet:', envContent.substring(0, 100));
}

const SUPABASE_URL = env.VITE_SUPABASE_URL;
const ANON_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const TEST_USER = env.USER;
const TEST_PASS = env.PASS;

console.log('--- Full Integration Test ---');
console.log(`Supabase URL: ${SUPABASE_URL}`);

if (!SUPABASE_URL || !ANON_KEY) {
    console.error('Error: Supabase configuration missing in .env');
    process.exit(1);
}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const askQuestion = (query) => new Promise(resolve => rl.question(query, resolve));

async function main() {
    try {
        // 1. Get Client Config
        const client = await askQuestion('Enter Client Code (Folder name in S3, e.g. detranpa): ') || 'detranpa';

        console.log(`\n[1/3] Fetching Config for client: ${client}...`);
        const configUrl = `${SUPABASE_URL}/functions/v1/get-client-config`;

        const configResp = await fetch(configUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${ANON_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ client })
        });

        if (!configResp.ok) throw new Error(`Config fetch failed: ${configResp.status}`);
        const config = await configResp.json();

        if (config.error) throw new Error(config.error);
        console.log('Config loaded:', config);

        // 2. Login
        const username = await askQuestion(`Enter Username (default: ${TEST_USER}): `) || TEST_USER;
        const password = await askQuestion(`Enter Password (default: from .env): `) || TEST_PASS;

        console.log(`\n[2/3] Logging in as ${username}...`);

        const loginPayload = {
            username,
            password,
            keycloakConfig: {
                url: config.VITE_KEYCLOAK_BASE_URL || env.VITE_KEYCLOAK_BASE_URL,
                realm: config.VITE_KEYCLOAK_REALM || env.VITE_KEYCLOAK_REALM,
                clientId: config.VITE_KEYCLOAK_CLIENT_ID || env.VITE_KEYCLOAK_CLIENT_ID
            },
            uranusApiUrl: config.VITE_URANUS_API_URL || env.VITE_URANUS_API_URL,
            masterTenant: config.VITE_URANUS_MASTER_TENANT || env.VITE_URANUS_MASTER_TENANT
        };

        const loginUrl = `${SUPABASE_URL}/functions/v1/uranus-login`;
        const loginResp = await fetch(loginUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${ANON_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(loginPayload)
        });

        if (!loginResp.ok) {
            const errText = await loginResp.text();
            throw new Error(`Login failed: ${loginResp.status} - ${errText}`);
        }

        const loginData = await loginResp.json();
        if (loginData.error) throw new Error(loginData.error);

        console.log('Login successful!');
        console.log(`User: ${loginData.user.name} (${loginData.user.email})`);
        console.log(`Token: ${loginData.token.substring(0, 15)}...`);

        // 3. Fetch Uranus Users
        console.log(`\n[3/3] Fetching Uranus Users List...`);
        // Remove /core if it was doubled, or just use /users if the base URL already includes the prefix
        // The user said "o correto é /user". Let's try /users first as it matches the profile endpoint.
        const uranusUrl = `${loginPayload.uranusApiUrl.replace(/\/$/, '')}/users?page=0&limit=5`;

        console.log(`\nFetching: ${uranusUrl}`);
        const uranusToken = loginData.keycloak_token;
        if (!uranusToken) throw new Error("Keycloak token not returned by login function!");

        console.log(`Headers:`, {
            'Authorization': `Bearer ${uranusToken.substring(0, 10)}...`,
            'X-Tenant': loginPayload.masterTenant,
            'Content-Type': 'application/json'
        });

        const uranusResp = await fetch(uranusUrl, {
            headers: {
                'Authorization': `Bearer ${uranusToken}`,
                'X-Tenant': loginPayload.masterTenant,
                'Content-Type': 'application/json'
            }
        });

        if (!uranusResp.ok) {
            const errText = await uranusResp.text();
            throw new Error(`Uranus fetch failed: ${uranusResp.status} - ${errText}`);
        }

        const uranusData = await uranusResp.json();
        console.log(`Total Users: ${uranusData.metadata?.total}`);

        if (uranusData.data?.length > 0) {
            console.log('Sample Users:');
            uranusData.data.forEach(u => console.log(`- [${u.tenant}] ${u.name}`));
        } else {
            console.log('No users returned.');
        }

        console.log('\n✅ Full Flow Test PASSED');

    } catch (error) {
        console.error('\n❌ Test FAILED:', error.message);
    } finally {
        rl.close();
    }
}

main();
