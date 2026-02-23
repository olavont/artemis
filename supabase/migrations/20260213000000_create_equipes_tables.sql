-- Create equipes table
create table if not exists public.equipes (
    id uuid not null default gen_random_uuid(),
    nome text not null,
    tenant text,
    created_at timestamp with time zone not null default now(),
    constraint equipes_pkey primary key (id)
);

-- Create equipe_membros table
create table if not exists public.equipe_membros (
    id uuid not null default gen_random_uuid(),
    equipe_id uuid not null,
    user_id uuid not null, -- Uranus User ID
    user_name text, -- Cache for display
    tenant text,
    created_at timestamp with time zone not null default now(),
    constraint equipe_membros_pkey primary key (id),
    constraint equipe_membros_equipe_id_fkey foreign key (equipe_id) references public.equipes(id) on delete cascade
);

-- Create equipe_viaturas table
create table if not exists public.equipe_viaturas (
    id uuid not null default gen_random_uuid(),
    equipe_id uuid not null,
    viatura_id uuid not null,
    tenant text,
    created_at timestamp with time zone not null default now(),
    constraint equipe_viaturas_pkey primary key (id),
    constraint equipe_viaturas_equipe_id_fkey foreign key (equipe_id) references public.equipes(id) on delete cascade,
    constraint equipe_viaturas_viatura_id_fkey foreign key (viatura_id) references public.viaturas(id) on delete cascade
);

-- Enable RLS
alter table public.equipes enable row level security;
alter table public.equipe_membros enable row level security;
alter table public.equipe_viaturas enable row level security;

-- Drop existing policies to ensure idempotency
drop policy if exists "Users can view equipes from their tenant" on public.equipes;
drop policy if exists "Users can insert equipes for their tenant" on public.equipes;
drop policy if exists "Users can update equipes for their tenant" on public.equipes;
drop policy if exists "Users can delete equipes for their tenant" on public.equipes;

drop policy if exists "Users can view equipe_membros from their tenant" on public.equipe_membros;
drop policy if exists "Users can insert equipe_membros for their tenant" on public.equipe_membros;
drop policy if exists "Users can delete equipe_membros for their tenant" on public.equipe_membros;

drop policy if exists "Users can view equipe_viaturas from their tenant" on public.equipe_viaturas;
drop policy if exists "Users can insert equipe_viaturas for their tenant" on public.equipe_viaturas;
drop policy if exists "Users can delete equipe_viaturas for their tenant" on public.equipe_viaturas;

-- Policies for equipes
create policy "Users can view equipes from their tenant"
    on public.equipes for select
    using (tenant = get_my_tenant());

create policy "Users can insert equipes for their tenant"
    on public.equipes for insert
    with check (tenant = get_my_tenant());

create policy "Users can update equipes for their tenant"
    on public.equipes for update
    using (tenant = get_my_tenant());

create policy "Users can delete equipes for their tenant"
    on public.equipes for delete
    using (tenant = get_my_tenant());

-- Policies for equipe_membros
create policy "Users can view equipe_membros from their tenant"
    on public.equipe_membros for select
    using (tenant = get_my_tenant());

create policy "Users can insert equipe_membros for their tenant"
    on public.equipe_membros for insert
    with check (tenant = get_my_tenant());

create policy "Users can delete equipe_membros for their tenant"
    on public.equipe_membros for delete
    using (tenant = get_my_tenant());

-- Policies for equipe_viaturas
create policy "Users can view equipe_viaturas from their tenant"
    on public.equipe_viaturas for select
    using (tenant = get_my_tenant());

create policy "Users can insert equipe_viaturas for their tenant"
    on public.equipe_viaturas for insert
    with check (tenant = get_my_tenant());

create policy "Users can delete equipe_viaturas for their tenant"
    on public.equipe_viaturas for delete
    using (tenant = get_my_tenant());
