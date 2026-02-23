import * as dotenv from 'dotenv';

dotenv.config({ path: '.env' });

const uranusApiUrl = process.env.URANUS_API_URL || "https://account.des.aureaphigital.com:8443"
const masterTenant = process.env.URANUS_TENANT || "des-aureaphigital"
// We don't have a valid Keycloak access token here easily, but we can check if it's an API shape issue if we could authenticate.
// Instead, I will add some debug logs directly to proxy-data and redeploy to see what Uranus returns.
console.log("This script requires a valid Keycloak token to hit Uranus directly.");
