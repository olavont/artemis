import { S3Client, GetObjectCommand } from "npm:@aws-sdk/client-s3@3.454.0";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const { client } = await req.json();

        if (!client) {
            throw new Error('Client name is required');
        }

        // AWS Credentials from Environment Variables
        const accessKeyId = Deno.env.get('AWS_ACCESS_KEY_ID');
        const secretAccessKey = Deno.env.get('AWS_SECRET_ACCESS_KEY');
        const region = Deno.env.get('AWS_REGION') || 'sa-east-1';

        if (!accessKeyId || !secretAccessKey) {
            console.error("Missing AWS Credentials in Environment");
            throw new Error('Server misconfiguration: Missing AWS Credentials');
        }

        const s3Client = new S3Client({
            region,
            credentials: {
                accessKeyId,
                secretAccessKey,
            },
        });

        const bucketName = 'configs-uranus-prod';
        const key = `${client.toUpperCase()}/artemis/.env`;

        console.log(`Fetching config for client: ${client} (key: ${key}) from s3://${bucketName}`);

        const command = new GetObjectCommand({
            Bucket: bucketName,
            Key: key,
        });

        try {
            const response = await s3Client.send(command);

            if (!response.Body) {
                throw new Error('Empty response body from S3');
            }

            // Read stream to string
            const str = await response.Body.transformToString();

            // Parse .env content to JSON
            const config: Record<string, string> = {};
            const lines = str.split('\n');
            for (const line of lines) {
                const trimmed = line.trim();
                if (trimmed && !trimmed.startsWith('#')) {
                    const [k, v] = trimmed.split('=');
                    if (k && v) {
                        // Remove quotes if present
                        // SECURITY: Only expose public variables (prefixed with VITE_)
                        if (k.trim().startsWith('VITE_')) {
                            config[k.trim()] = v.trim().replace(/^["'](.*)["']$/, '$1');
                        }
                    }
                }
            }

            return new Response(
                JSON.stringify(config),
                { headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );

        } catch (s3Error: any) {
            console.error("S3 Error:", s3Error);
            if (s3Error.name === 'NoSuchKey') {
                return new Response(
                    JSON.stringify({ error: `Configuration not found for client: ${client}. Key: ${key}` }),
                    { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
                );
            }
            if (s3Error.name === 'AccessDenied') { // Common S3 error code
                return new Response(
                    JSON.stringify({ error: `Access Denied to configuration for client: ${client}` }),
                    { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
                );
            }
            throw s3Error;
        }

    } catch (error: any) {
        console.error("Edge Function Error:", error);
        return new Response(
            JSON.stringify({ error: error.message }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
    }
});
