alter table "public"."profiles" add column "full_name" text;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, nome, full_name, matricula, perfil)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'nome', NEW.email),
    NEW.raw_user_meta_data->>'matricula',
    COALESCE((NEW.raw_user_meta_data->>'perfil')::perfil_usuario, 'gestor')
  );
  RETURN NEW;
END;
$$;
