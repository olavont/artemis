$envFile = Get-Content .env
$anonKeyLine = ($envFile | Where-Object { $_ -match "VITE_SUPABASE_PUBLISHABLE_KEY" })
$anonKey = $anonKeyLine.Split("=")[1].Trim('"')

$headers = @{ 
    "apikey" = $anonKey
    "Authorization" = "Bearer $anonKey"
    "Prefer" = "count=exact"
}

$response = Invoke-RestMethod -Uri "https://scvjvglrzriqkirpotxq.supabase.co/rest/v1/tenant_users?select=id&limit=1" -Headers $headers -Method Get -ResponseHeadersVariable resHeaders

Write-Output "Range: $($resHeaders['Content-Range'])"
