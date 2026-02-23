import fs from 'fs';
import path from 'path';
import readline from 'readline';

// Load .env manually since we don't have dotenv
const envPath = path.resolve(process.cwd(), '..', '.env'); // Assuming running from artemis/scripts/
const envContent = fs.readFileSync(envPath, 'utf-8');
const env = {};
envContent.split('\n').forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
        let value = match[2].trim();
        if (value.startsWith('"') && value.endsWith('"')) {
            value = value.slice(1, -1);
        }
        env[match[1].trim()] = value;
    }
});

const URANUS_API_URL = env.VITE_URANUS_API_URL;
const MASTER_TENANT = env.VITE_URANUS_MASTER_TENANT; // Or URANUS_TENANT if that's what's used in proxy

console.log('--- Uranus API Test Script ---');
console.log(`API URL: ${URANUS_API_URL}`);
console.log(`Master Tenant: ${MASTER_TENANT}`);

if (!URANUS_API_URL) {
    console.error('Error: VITE_URANUS_API_URL not found in .env');
    process.exit(1);
}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question('Please enter your Uranus Access Token (Bearer token): ', async (token) => {
    if (!token) {
        console.error('Token is required!');
        rl.close();
        return;
    }

    // Clean token if user pasted "Bearer " prefix
    const accessToken = token.replace(/^Bearer\s+/i, '').trim();

    try {
        const url = `${URANUS_API_URL.replace(/\/$/, '')}/core/users?page=0&limit=10`;
        console.log(`\nFetching: ${url}`);

        const start = Date.now();
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'X-Tenant': MASTER_TENANT,
                'Content-Type': 'application/json'
            }
        });
        const duration = Date.now() - start;

        console.log(`Response Status: ${response.status} ${response.statusText}`);
        console.log(`Duration: ${duration}ms`);

        if (!response.ok) {
            const text = await response.text();
            console.error('Error Body:', text);
        } else {
            const json = await response.json();
            console.log('\n--- Response Data ---');
            console.log(`Total records: ${json.metadata?.total || 'N/A'}`);
            console.log(`Records in this page: ${json.data?.length || 0}`);

            if (json.data && json.data.length > 0) {
                console.log('\nFirst 3 users:');
                json.data.slice(0, 3).forEach(u => {
                    console.log(`- [${u.id}] ${u.name} (${u.login}) - Tenant: ${u.tenant}`);
                });
            } else {
                console.log('No users found.');
            }

            console.log('\nSUCCESS: API is reachable and returning data.');
            console.log('Verify if the "Tenant" field above matches what you expect from the S3 folder structure.');
        }

    } catch (error) {
        console.error('Fetch Error:', error);
    } finally {
        rl.close();
    }
});
