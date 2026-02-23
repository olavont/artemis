ALTER TABLE "public"."itens_viatura" 
ADD COLUMN IF NOT EXISTS "possui_patrimonio" boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS "codigo_patrimonio" text;
