-- Create sinistros table
create table if not exists public.sinistros (
    id uuid not null default gen_random_uuid(),
    protocolo_empenho_id uuid not null,
    descricao text not null,
    agente_id uuid not null,
    tenant text,
    created_at timestamp with time zone not null default now(),
    constraint sinistros_pkey primary key (id),
    constraint sinistros_protocolo_empenho_id_fkey foreign key (protocolo_empenho_id) references public.protocolos_empenho(id),
    constraint sinistros_agente_id_fkey foreign key (agente_id) references public.profiles(id)
);

-- Create fotos_sinistro table
create table if not exists public.fotos_sinistro (
    id uuid not null default gen_random_uuid(),
    sinistro_id uuid not null,
    url_foto text not null,
    tenant text,
    created_at timestamp with time zone not null default now(),
    constraint fotos_sinistro_pkey primary key (id),
    constraint fotos_sinistro_sinistro_id_fkey foreign key (sinistro_id) references public.sinistros(id) on delete cascade
);

-- Enable RLS
alter table public.sinistros enable row level security;
alter table public.fotos_sinistro enable row level security;

-- Policies for sinistros
create policy "Users can view sinistros from their tenant"
    on public.sinistros for select
    using (tenant = get_my_tenant());

create policy "Users can insert sinistros for their tenant"
    on public.sinistros for insert
    with check (tenant = get_my_tenant());

-- Policies for fotos_sinistro
create policy "Users can view fotos_sinistro from their tenant"
    on public.fotos_sinistro for select
    using (tenant = get_my_tenant());

create policy "Users can insert fotos_sinistro for their tenant"
    on public.fotos_sinistro for insert
    with check (tenant = get_my_tenant());
