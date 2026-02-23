

GET {gateway_uranus_URL_s3}/uranus/core/users

MODELO DE RESPOSTA:


            "id": "9bae743c-64a6-4585-8c21-437395f31442",
            "name": "Filipe Costa",
            "login": "filipe.costa",
            "email": "filipe.costa@aureaphygital.com",
            "tenant": "saas2-detranpa",
            "active": true,
            "groups": [
                {
                    "id": "412ba8fa-a229-4318-a759-05ed6df02d4f",
                    "name": "Administrador",
                    "alias": "administrador",
                    "active": true
                }
            ],
            "departments": {
                "id": "7ce79843-a0e8-459f-9efe-3b545b701293",
                "name": "Aurea TI",
                "alias": "aurea_ti_164"
            }
        

###### ROTA FRONTEND
Request URL
https://detranpa.uranus.aureaphigital.com/api/users?&page=0&limit=15
Request Method
GET
Status Code
200 OK
Remote Address
108.139.113.127:443
Referrer Policy
strict-origin-when-cross-origin
content-encoding
br
content-type
application/json; charset=utf-8
date
Fri, 13 Feb 2026 15:10:14 GMT
vary
accept-encoding
via
1.1 16632ad173e76a9e54bc23a60b6c169a.cloudfront.net (CloudFront)
x-amz-apigw-id
YubAmGyVmjQFSSA=
x-amz-cf-id
qxJZZ_kbspMwhVBK8pYLSZhftO9FNMv_UP-RVIO10VFMgtpx6nl6Lg==
x-amz-cf-pop
FOR50-P2
x-amzn-requestid
6f6ce638-6587-4f02-9143-00702ba3870f
x-amzn-trace-id
Root=1-698f3ed0-1adc6b731ab040a009fac5bb;Parent=3ad6bb4400a6635e;Sampled=0;Lineage=1:6a4e9376:0
x-cache
Miss from cloudfront
:authority
detranpa.uranus.aureaphigital.com
:method
GET
:path
/api/users?&page=0&limit=15
:scheme
https
accept
*/*
accept-encoding
gzip, deflate, br, zstd
accept-language
pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7
authorization
Bearer eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIiwia2lkIiA6ICJIZGFlb2x6dGN1T3Vob1YyNjNEMFdyRnQ3dG1EYUpKaVRQT2NMUzRfbGFVIn0.eyJleHAiOjE3NzEwMDA5NTAsImlhdCI6MTc3MDk5Mzc1MCwiYXV0aF90aW1lIjoxNzcwOTkzNzQ5LCJqdGkiOiI5NzA2NTM4My03YTRiLTRjNDEtOTJiYi01OTM2NGExMDNhMjQiLCJpc3MiOiJodHRwczovL2FjY291bnQucHJkLXNhYXMyLmF1cmVhcGhpZ2l0YWwuY29tOjg0NDMvcmVhbG1zL3NhYXMyLWRldHJhbnBhIiwiYXVkIjoiYWNjb3VudCIsInN1YiI6IjYwZWJiNzg3LTZiZWMtNGQzYy1hNDYzLWIxNzM3MjljZjRmMSIsInR5cCI6IkJlYXJlciIsImF6cCI6InBvcnRhbF9zYWFzMl9hdXRob3JpemF0aW9uX2NvZGUiLCJzaWQiOiI4OGZjMDRlOC1mY2FhLTQxNGUtODRmOS1jMTNmNzgxY2E0MTYiLCJhY3IiOiIxIiwiYWxsb3dlZC1vcmlnaW5zIjpbImh0dHBzOi8vdGFsb25hcmlvLmRldHJhbi5wYS5nb3YuYnIiLCJodHRwczovL2RldHJhbnBhLnVyYW51cy5hdXJlYXBoaWdpdGFsLmNvbSIsImh0dHBzOi8vcG9ydGFsLWFkbWluLmRldHJhbi5wYS5nb3YuYnIiLCJodHRwczovL2RldHJhbnBhLmhlbGlvcy5hdXJlYXBoaWdpdGFsLmNvbSIsImh0dHA6Ly9sb2NhbGhvc3Q6MzAwMCJdLCJyZWFsbV9hY2Nlc3MiOnsicm9sZXMiOlsib2ZmbGluZV9hY2Nlc3MiLCJkZWZhdWx0LXJvbGVzLXNhYXMyLWRldHJhbnBhIiwidW1hX2F1dGhvcml6YXRpb24iXX0sInJlc291cmNlX2FjY2VzcyI6eyJhY2NvdW50Ijp7InJvbGVzIjpbIm1hbmFnZS1hY2NvdW50IiwibWFuYWdlLWFjY291bnQtbGlua3MiLCJ2aWV3LXByb2ZpbGUiXX19LCJzY29wZSI6Im9wZW5pZCBwcm9maWxlIGVtYWlsIiwiZW1haWxfdmVyaWZpZWQiOmZhbHNlLCJwcmVmZXJyZWRfdXNlcm5hbWUiOiJvbGF2by5uZXRvIiwiZW1haWwiOiJvbGF2by5uZXRvQGF1cmVhcGh5Z2l0YWwuY29tIn0.OmfkwRdFMU2GVaqbdhMJ3icHwumi4TooE0SIp45O4nYTF2mundecvIy0SV774MY7-Cf74FSQcy_KYkspsg8rv0_8MQvPntCi2HFMY7IKeYI885kb4suyEJ9P1bolxwx6aI7TCoG89fOV92vitfo0GQ6BdLamryP3XrxLgxxInlEpZegBBvrA3TRhSg9JkAbqVbbXLzBfQpRsjj9oJOMKxAGOWGI-dv7uYB7V59kYlGSCAQZHLeedM24RjXdfI93Y62YvBIRl4SWjWetuuv3gYAbjdX_CRojuy6rcE6FEL3PqyycRJpfmMeSt-N3KMlbDrvWOXRVrgzG2Azc6Qku4MA
priority
u=1, i
referer
https://detranpa.uranus.aureaphigital.com/users
sec-ch-ua
"Not(A:Brand";v="8", "Chromium";v="144", "Google Chrome";v="144"
sec-ch-ua-mobile
?0
sec-ch-ua-platform
"Windows"
sec-fetch-dest
empty
sec-fetch-mode
cors
sec-fetch-site
same-origin
user-agent
Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36
x-gatewayurl
https://gateway.saas2.aureaphigital.com/
x-tenant
saas2-detranpa