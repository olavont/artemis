# Arquitetura de Autenticação e Configuração Dinâmica

Este documento descreve o fluxo de autenticação implementado no projeto, projetado para suportar múltiplos clientes (multi-tenant) com configurações dinâmicas.

A arquitetura integra **AWS S3** (Configuração), **Keycloak** (Identidade), **Uranus API** (Contexto do Usuário) e **Supabase** (Banco de Dados e Sessão).

## Visão Geral do Fluxo

```mermaid
sequenceDiagram
    participant Client as Frontend (React)
    participant Edge S3 as Edge Function (get-client-config)
    participant S3 as AWS S3 Bucket
    participant Keycloak as Keycloak Auth
    participant Edge Login as Edge Function (uranus-login)
    participant Uranus as Uranus API (Core)
    participant Supabase as Supabase Auth/DB

    Note over Client: 1. Início do Login
    Client->>Client: Usuário informa "Client ID"
    
    Note over Client, S3: 2. Carregamento de Configuração
    Client->>Edge S3: POST /get-client-config { client: "client_id" }
    Edge S3->>S3: GetObject "{CLIENT}/artemis/.env"
    S3-->>Edge S3: Raw .env content
    Edge S3-->>Client: Configuração (Convertida para JSON)

    Note over Client, Keycloak: 3. Autenticação Primária
    Client->>Keycloak: Login (Direct Grant / OAuth)
    Keycloak-->>Client: Access Token & ID Token

    Note over Client, Supabase: 4. Unificação da Sessão & Contexto
    Client->>Edge Login: POST /uranus-login { token, uranusApiUrl, masterTenant }
    Edge Login->>Uranus: GET /users/{username} (Valida Token Keycloak)
    Uranus-->>Edge Login: Dados do Usuário (Tenant, Perfil, Grupos)
    
    Edge Login->>Supabase: Admin GetUserByEmail (Existe?)
    alt Usuário Novo
        Edge Login->>Supabase: Admin CreateUser (Email, Meta: Tenant, Perfil)
    else Usuário Existente
        Edge Login->>Supabase: Admin UpdateUser (Sync Meta)
    end
    
    Edge Login->>Supabase: Admin SignChain (Cria Sessão Supabase)
    Supabase-->>Edge Login: Supabase Session Token
    Edge Login-->>Client: Sessão Unificada (Supabase + Dados Uranus)

    Note over Client: Login Concluído
    Client->>Client: Armazena Sessão e Redireciona
```

## Detalhamento das Etapas

### 1. Carregamento de Configuração Dinâmica (`S3`)

Para permitir que o mesmo frontend atenda a diversos clientes (Tenants) com configurações de identidade diferentes (Realms do Keycloak distintos), a configuração não é "hardcoded" no `.env`.

*   **Entrada:** O usuário digita um "Identificador do Cliente" (ex: `detran-pa`, `empresa-x`).
*   **Processo:**
    1.  O Frontend chama a Supabase Edge Function `get-client-config`.
    2.  A função busca um arquivo **.env** no S3: `s3://bucket-name/{CLIENT_UPPERCASE}/artemis/.env`.
    3.  Este arquivo segue o padrão de variáveis de ambiente (`KEY=VALUE`).
    4.  A Edge Function converte esse conteúdo para JSON e retorna para o frontend.
*   **Vantagem:** Permite usar a mesma estrutura de configuração de backend para o frontend, mantendo compatibilidade.

### 2. Autenticação Keycloak

O Frontend utiliza a configuração recebida para autenticar o usuário no Keycloak correto. O projeto suporta o fluxo *Direct Access Grant* (Login/Senha direto na tela) ou *Authorization Code*.

*   **Resultado:** Um JWT (Access Token) válido emitido pelo Keycloak.

### 3. Sincronização de Sessão (`Uranus` + `Supabase`)

O Supabase não confia nativamente no token do Keycloak. Precisamos "trocar" a identidade do Keycloak por uma Sessão do Supabase para usar o Banco de Dados e as Realtime subscriptions com segurança (RLS - Row Level Security).

*   **Edge Function:** `uranus-login`
*   **Entradas:**
    *   `accessToken`: O token JWT do Keycloak.
    *   `uranusApiUrl`: URL da API Uranus (vinda do Config S3).
    *   `masterTenant`: Tenant mestre (vindo do Config S3).
*   **Validação (Uranus):** A função chama a API do Uranus para garantir que o usuário existe e obter seus dados mais recentes (ex: qual é o `tenant_id` real dele, quais grupos pertence).
*   **Sincronização (Supabase Auth):**
    *   A função verifica se existe um usuário no `auth.users` do Supabase com aquele email.
    *   **Tratamento de Colisão:** Se o email já existe mas pertence a outro tenant (cenário multi-tenant onde o mesmo email é usado em clientes diferentes), a função cria o usuário com um "alias" de email (ex: `fulano+tenantX@email.com`) para evitar conflitos.
    *   **Metadados:** Os dados cruciais (`tenant_id`, `profile`, `groups`) são salvos no `app_metadata` do usuário Supabase. Isso é fundamental para que as políticas de segurança (RLS) funcionem.
*   **Emissão de Token:** A função gera e retorna tokens de acesso nativos do Supabase (`access_token`, `refresh_token`).

### 4. Row Level Security (RLS)

Com a sessão Supabase estabelecida e os metadados (`tenant_id`) gravados no token, o banco de dados filtras automaticamente os dados.

*   Exemplo de Política:
    ```sql
    -- Usuário só vê dados do seu próprio tenant
    CREATE POLICY "Tenant Isolation" ON public.courses
    USING ( tenant_id = (auth.jwt() -> 'app_metadata' ->> 'tenant_id') );
    ```

## Estrutura de Arquivos Recomendada

Se for replicar essa estrutura, você precisará de:

1.  **Frontend**:
    *   `UserContext.tsx`: Gerencia o estado e orquestra as chamadas.
    *   `Login.tsx`: UI para capturar Client ID e Credenciais.

2.  **Supabase Functions**:
    *   `supabase/functions/get-client-config/index.ts`: Proxy seguro para o S3.
    *   `supabase/functions/uranus-login/index.ts`: Lógica de validação e troca de token.

3.  **Configuração S3**:
    *   Bucket privado.
    *   Estrutura de pastas: `/{CLIENT_ID}/academy/.env`.
    *   Conteúdo do arquivo em formato chave=valor.

## Pontos de Atenção (Troubleshooting)

*   **CORS**: As Edge Functions precisam responder corretamente aos headers `OPTIONS` para permitir chamadas do browser.
*   **Permissões S3**: A Edge Function precisa ter credenciais (AWS Access Key/Secret) com permissão `s3:GetObject` no bucket.
*   **Duplicidade de Emails**: Se o seu sistema permite que a mesma pessoa (mesmo email) esteja em tenants diferentes, a lógica de "Alias de Email" no `uranus-login` é obrigatória para o Supabase Auth não rejeitar o cadastro.
