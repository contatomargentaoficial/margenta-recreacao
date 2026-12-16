-- ========================================================
-- MARGENTA RECREAÇÃO - MARCA DA EMPRESA NO ORÇAMENTO (logo, cor e contatos)
-- A empresa envia a logo, escolhe a cor e informa os contatos que quer mostrar. Isso aparece no
-- orçamento impresso/PDF e na página do link do cliente, deixando tudo com a cara da empresa.
--
-- PRIVACIDADE (LGPD): os dados da marca são os que a empresa escolhe divulgar ao cliente (logo,
-- telefone, e-mail, site, endereço, CNPJ/CPF se quiser). Ficam em tabela só da empresa dona (RLS)
-- e só chegam ao cliente por orcamento_publico, para quem tem o código de 64 caracteres.
-- A logo fica num bucket público de leitura (como a foto do recreador), com nome aleatório e
-- escrita só na pasta da própria empresa; tipos aceitos: PNG, JPG e WebP até 1 MB.
-- Pré-requisito: 20270111_checklist_festa.sql. Idempotente.
-- ========================================================

CREATE TABLE IF NOT EXISTS public.crm_marca (
    empresa_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    logo_path     TEXT CHECK (logo_path IS NULL OR char_length(logo_path) <= 200),
    nome          TEXT CHECK (char_length(nome) <= 80),
    cor           TEXT NOT NULL DEFAULT '#4F46E5' CHECK (cor ~ '^#[0-9A-Fa-f]{6}$'),
    telefone      TEXT CHECK (char_length(telefone) <= 30),
    email         TEXT CHECK (char_length(email) <= 80),
    site          TEXT CHECK (char_length(site) <= 80),
    instagram     TEXT CHECK (char_length(instagram) <= 40),
    endereco      TEXT CHECK (char_length(endereco) <= 120),
    documento     TEXT CHECK (char_length(documento) <= 30),
    rodape        TEXT CHECK (char_length(rodape) <= 300),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.crm_marca ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_marca_dono ON public.crm_marca;
CREATE POLICY crm_marca_dono ON public.crm_marca FOR ALL TO authenticated
    USING (empresa_id = auth.uid())
    WITH CHECK (empresa_id = auth.uid()
                AND EXISTS (SELECT 1 FROM perfis p WHERE p.id = auth.uid() AND p.tipo = 'proprietario')
                AND (logo_path IS NULL OR logo_path LIKE auth.uid()::text || '/%'));
REVOKE ALL ON public.crm_marca FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_marca TO authenticated;

DROP TRIGGER IF EXISTS crm_marca_plano ON public.crm_marca;
CREATE TRIGGER crm_marca_plano BEFORE INSERT OR UPDATE OR DELETE ON public.crm_marca
    FOR EACH ROW EXECUTE FUNCTION public.trg_crm_checar_plano();

-- Bucket da logo (leitura pública, nome aleatório; escrita só na pasta da própria empresa)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('logos-empresa', 'logos-empresa', TRUE, 1048576, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS logo_gravar ON storage.objects;
CREATE POLICY logo_gravar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'logos-empresa' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS logo_apagar ON storage.objects;
CREATE POLICY logo_apagar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'logos-empresa' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Uso interno de orcamento_publico: a marca como JSON (NULL se a empresa não configurou).
CREATE OR REPLACE FUNCTION public.marca_publica(p_empresa UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object('nome', m.nome, 'logo_path', m.logo_path, 'cor', m.cor, 'telefone', m.telefone, 'email', m.email,
                              'site', m.site, 'instagram', m.instagram, 'endereco', m.endereco,
                              'documento', m.documento, 'rodape', m.rodape)
      FROM crm_marca m WHERE m.empresa_id = p_empresa
$$;
REVOKE EXECUTE ON FUNCTION public.marca_publica(UUID) FROM public, anon, authenticated;

-- Página do cliente. Devolve NULL se o link não existe, está desligado ou a mensalidade atrasou.
CREATE OR REPLACE FUNCTION public.orcamento_publico(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o crm_orcamentos;
    n crm_negocios;
    v_empresa TEXT;
BEGIN
    IF char_length(COALESCE(p_token, '')) <> 64 THEN RETURN NULL; END IF;
    SELECT * INTO o FROM crm_orcamentos WHERE token = p_token AND link_ativo;
    IF NOT FOUND OR NOT public.crm_pode_editar(o.empresa_id) THEN RETURN NULL; END IF;
    SELECT * INTO n FROM crm_negocios WHERE id = o.negocio_id;
    SELECT COALESCE(NULLIF(btrim(empresa_nome), ''), nome) INTO v_empresa FROM perfis WHERE id = o.empresa_id;

    UPDATE crm_orcamentos SET aberto_em = COALESCE(aberto_em, NOW()), abertos = abertos + 1 WHERE id = o.id;

    RETURN jsonb_build_object(
        'empresa', v_empresa, 'titulo', n.titulo, 'data_evento', n.data_evento, 'horario', n.horario,
        'local', n.local, 'itens', o.itens, 'desconto', o.desconto, 'total', o.total,
        'sinal', n.sinal_valor, 'condicao_pagto', n.condicao_pagto, 'validade', o.validade,
        'observacoes', o.observacoes, 'resposta', o.resposta,
        'vencido', (o.validade IS NOT NULL AND o.validade < public.hoje_br()),
        'pix', CASE WHEN o.resposta = 'aceito' THEN public.pix_do_sinal(o.empresa_id, n.sinal_valor, o.negocio_id) END,
        'marca', public.marca_publica(o.empresa_id)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.orcamento_publico(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.orcamento_publico(TEXT) TO anon, authenticated;
