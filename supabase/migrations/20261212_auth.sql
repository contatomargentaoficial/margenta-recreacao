-- ========================================================
-- MARGENTA RECREAÇÃO - AUTENTICAÇÃO (Supabase Auth)
-- Liga proprietários e recreadores a auth.users.
-- Rodar no SQL Editor do Supabase (é idempotente).
-- ========================================================

-- 1. Perfil de cada usuário autenticado
CREATE TABLE IF NOT EXISTS perfis (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('proprietario', 'recreador')),
    nome VARCHAR(255) NOT NULL,
    empresa_nome VARCHAR(255),           -- só para proprietário
    criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Recreador ligado à conta de login + regra de privacidade
ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
-- true  = aberto para a rede Margenta (todas as empresas veem)
-- false = privado (só a empresa que o cadastrou vê)
ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS disponivel_rede BOOLEAN NOT NULL DEFAULT TRUE;
-- Empresa (proprietário) que cadastrou/convidou o recreador
ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS empresa_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- 3. Evento pertence a um proprietário (preenchido automaticamente)
ALTER TABLE eventos ADD COLUMN IF NOT EXISTS proprietario_id UUID REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_eventos_proprietario ON eventos(proprietario_id);

-- 4. Ao criar a conta, gera o perfil (e a ficha de recreador) a partir dos metadados do cadastro.
--    Roda como SECURITY DEFINER para funcionar mesmo com confirmação de e-mail ligada (sem sessão ainda).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_tipo TEXT := meta->>'tipo';
    v_nome TEXT := COALESCE(NULLIF(meta->>'nome', ''), split_part(NEW.email, '@', 1));
    v_empresa UUID;
BEGIN
    IF v_tipo NOT IN ('proprietario', 'recreador') THEN
        RETURN NEW; -- conta sem tipo (ex.: criada pelo painel): ignora
    END IF;

    INSERT INTO perfis (id, tipo, nome, empresa_nome)
    VALUES (NEW.id, v_tipo, v_nome, NULLIF(meta->>'empresa_nome', ''))
    ON CONFLICT (id) DO NOTHING;

    IF v_tipo = 'recreador' THEN
        -- empresa_id só é aceito se for de fato um proprietário
        SELECT p.id INTO v_empresa FROM perfis p
        WHERE p.tipo = 'proprietario' AND p.id::text = meta->>'empresa_id';

        INSERT INTO profissionais (nome, email, telefone, pix_chave, especialidades, disponivel_rede, empresa_id, user_id)
        VALUES (
            v_nome,
            NEW.email,
            COALESCE(meta->>'telefone', ''),
            NULLIF(meta->>'pix_chave', ''),
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(meta->'especialidades')), '{}'),
            COALESCE((meta->>'disponivel_rede')::boolean, TRUE),
            v_empresa,
            NEW.id
        )
        -- Recreador que já existia (cadastrado pela empresa) passa a ter login
        ON CONFLICT (email) DO UPDATE SET user_id = EXCLUDED.user_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Perfis: cada um lê apenas o próprio
ALTER TABLE perfis ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "perfil proprio" ON perfis;
CREATE POLICY "perfil proprio" ON perfis FOR SELECT USING (auth.uid() = id);

-- Função de gatilho não deve ser chamável pela API
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
