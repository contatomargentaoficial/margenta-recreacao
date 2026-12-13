-- ========================================================
-- MARGENTA RECREAÇÃO - REGRAS DE SEGURANÇA (RLS)
-- Substitui o acesso aberto (anon_all_*) por regras por usuário logado.
-- Pré-requisito: 20261212_auth.sql
--
-- ATENÇÃO: NÃO rodar de novo depois de 20261212_escala_real.sql e 20261213_equipes_pagamentos.sql.
-- Este arquivo devolve permissões que aquelas migrações fecharam (telefone/PIX abertos,
-- convite editável direto). Se precisar reaplicar, rode em seguida as duas de novo.
-- ========================================================

-- Funções auxiliares (SECURITY DEFINER evita recursão entre políticas)
CREATE OR REPLACE FUNCTION public.meu_profissional_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM profissionais WHERE user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.sou_proprietario()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM perfis WHERE id = auth.uid() AND tipo = 'proprietario')
$$;

CREATE OR REPLACE FUNCTION public.evento_e_meu(p_evento UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM eventos WHERE id = p_evento AND proprietario_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.fui_convidado(p_evento UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM convites_escala
    WHERE evento_id = p_evento AND profissional_id = public.meu_profissional_id()
  )
$$;

REVOKE EXECUTE ON FUNCTION public.meu_profissional_id(), public.sou_proprietario(),
  public.evento_e_meu(UUID), public.fui_convidado(UUID) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.meu_profissional_id(), public.sou_proprietario(),
  public.evento_e_meu(UUID), public.fui_convidado(UUID) TO authenticated;

-- Fecha o acesso anônimo total
DROP POLICY IF EXISTS anon_all_eventos ON eventos;
DROP POLICY IF EXISTS anon_all_convites ON convites_escala;
DROP POLICY IF EXISTS anon_all_profissionais ON profissionais;

ALTER TABLE eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE convites_escala ENABLE ROW LEVEL SECURITY;
ALTER TABLE profissionais ENABLE ROW LEVEL SECURITY;

-- ---------- EVENTOS ----------
-- Proprietário: tudo nos próprios eventos
DROP POLICY IF EXISTS eventos_dono ON eventos;
CREATE POLICY eventos_dono ON eventos FOR ALL TO authenticated
  USING (proprietario_id = auth.uid())
  WITH CHECK (proprietario_id = auth.uid() AND public.sou_proprietario());

-- Recreador: só lê eventos para os quais foi convidado
DROP POLICY IF EXISTS eventos_convidado ON eventos;
CREATE POLICY eventos_convidado ON eventos FOR SELECT TO authenticated
  USING (public.fui_convidado(id));

-- ---------- PROFISSIONAIS ----------
-- Recreador: lê e edita a própria ficha
DROP POLICY IF EXISTS prof_proprio ON profissionais;
CREATE POLICY prof_proprio ON profissionais FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS prof_proprio_update ON profissionais;
CREATE POLICY prof_proprio_update ON profissionais FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Proprietário: vê quem está aberto na rede + os privados da própria empresa
DROP POLICY IF EXISTS prof_visiveis_empresa ON profissionais;
CREATE POLICY prof_visiveis_empresa ON profissionais FOR SELECT TO authenticated
  USING (public.sou_proprietario() AND (disponivel_rede IS TRUE OR empresa_id = auth.uid()));

-- Proprietário: cadastra recreador ligado à própria empresa
DROP POLICY IF EXISTS prof_cadastro_empresa ON profissionais;
CREATE POLICY prof_cadastro_empresa ON profissionais FOR INSERT TO authenticated
  WITH CHECK (public.sou_proprietario() AND empresa_id = auth.uid() AND user_id IS NULL);

-- ---------- CONVITES ----------
-- Proprietário: tudo nos convites dos próprios eventos
DROP POLICY IF EXISTS convites_dono ON convites_escala;
CREATE POLICY convites_dono ON convites_escala FOR ALL TO authenticated
  USING (public.evento_e_meu(evento_id))
  WITH CHECK (public.evento_e_meu(evento_id));

-- Recreador: lê e responde os próprios convites
DROP POLICY IF EXISTS convites_recreador ON convites_escala;
CREATE POLICY convites_recreador ON convites_escala FOR SELECT TO authenticated
  USING (profissional_id = public.meu_profissional_id());
DROP POLICY IF EXISTS convites_recreador_responde ON convites_escala;
CREATE POLICY convites_recreador_responde ON convites_escala FOR UPDATE TO authenticated
  USING (profissional_id = public.meu_profissional_id())
  WITH CHECK (profissional_id = public.meu_profissional_id());

-- ---------- PERMISSÕES DE TABELA ----------
-- O RLS só filtra linhas; o papel "authenticated" também precisa do GRANT.
-- O papel "anon" (sem login) perde todo acesso a estas tabelas.
REVOKE ALL ON eventos, convites_escala, profissionais, perfis FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON eventos, convites_escala, profissionais, perfis FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON eventos, convites_escala, profissionais TO authenticated;
GRANT SELECT ON perfis TO authenticated;
