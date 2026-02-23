-- Migration to create localidades and localidade_equipes tables

CREATE TABLE IF NOT EXISTS public.localidades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant TEXT NOT NULL,
    nome TEXT NOT NULL,
    endereco TEXT,
    uf VARCHAR(2),
    cidade TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.localidades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Localidades are visible by tenant"
    ON public.localidades FOR SELECT
    USING (tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid()));

CREATE POLICY "Localidades can be created by admin/gestor in their tenant"
    ON public.localidades FOR INSERT
    WITH CHECK (
        tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid())
        AND EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() AND profiles.perfil IN ('admin', 'gestor')
        )
    );

CREATE POLICY "Localidades can be updated by admin/gestor in their tenant"
    ON public.localidades FOR UPDATE
    USING (
        tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid())
        AND EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() AND profiles.perfil IN ('admin', 'gestor')
        )
    );

CREATE POLICY "Localidades can be deleted by admin/gestor in their tenant"
    ON public.localidades FOR DELETE
    USING (
        tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid())
        AND EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() AND profiles.perfil IN ('admin', 'gestor')
        )
    );


CREATE TABLE IF NOT EXISTS public.localidade_equipes (
    localidade_id UUID NOT NULL REFERENCES public.localidades(id) ON DELETE CASCADE,
    equipe_id UUID NOT NULL REFERENCES public.equipes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    PRIMARY KEY (localidade_id, equipe_id)
);

ALTER TABLE public.localidade_equipes ENABLE ROW LEVEL SECURITY;

-- Assuming proxy-data bypasses RLS, these are basic fallback policies:
CREATE POLICY "Localidade_Equipes visible to tenant members"
    ON public.localidade_equipes FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.localidades 
            WHERE localidades.id = localidade_equipes.localidade_id
            AND localidades.tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid())
        )
    );

CREATE POLICY "Localidade_Equipes modifiable by admin/gestor in tenant"
    ON public.localidade_equipes FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.localidades 
            WHERE localidades.id = localidade_equipes.localidade_id
            AND localidades.tenant = (SELECT tenant FROM public.profiles WHERE profiles.id = auth.uid())
        )
        AND EXISTS (
            SELECT 1 FROM public.profiles 
            WHERE profiles.id = auth.uid() AND profiles.perfil IN ('admin', 'gestor')
        )
    );
