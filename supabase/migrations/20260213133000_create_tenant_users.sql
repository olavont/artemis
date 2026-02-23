
-- Create tenant_users table
create table if not exists public.tenant_users (
    id uuid not null, -- Matches Uranus ID
    name text,
    email text,
    login text,
    tenant text not null,
    active boolean default true,
    created_at timestamp with time zone default now(),
    last_synced_at timestamp with time zone default now(),
    constraint tenant_users_pkey primary key (id)
);

-- Enable RLS
alter table public.tenant_users enable row level security;

-- Policies
create policy "Users can view tenant_users from their tenant"
    on public.tenant_users for select
    using (tenant = get_my_tenant());

create policy "Users can insert/update tenant_users for their tenant"
    on public.tenant_users for all
    using (tenant = get_my_tenant())
    with check (tenant = get_my_tenant());

-- Indexes for search performance
create index if not exists idx_tenant_users_tenant on public.tenant_users(tenant);
create index if not exists idx_tenant_users_name on public.tenant_users(name);
create index if not exists idx_tenant_users_email on public.tenant_users(email);
