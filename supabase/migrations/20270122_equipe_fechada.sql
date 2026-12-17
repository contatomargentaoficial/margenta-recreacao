-- Equipe fechada: a empresa marca a equipe como fechada. Quem está nela NÃO aparece para outras empresas
-- (convites, "Já trabalharam comigo", perfil, vitrine futura), mesmo que o recreador tenha ligado "disponível na rede".
-- A regra é calculada na hora (não depende do interruptor do recreador): ser de uma equipe fechada vale mais.
-- Idempotente. Nada é apagado; nenhum dado existente muda ao aplicar (Birutas hoje tem 0 membros).

ALTER TABLE public.perfis ADD COLUMN IF NOT EXISTS equipe_fechada BOOLEAN NOT NULL DEFAULT FALSE;

-- Empresa dona da equipe fechada de que o recreador faz parte (NULL = não está em equipe fechada).
CREATE OR REPLACE FUNCTION public.exclusivo_de(p_prof UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.empresa_id FROM equipe_membros m JOIN perfis p ON p.id = m.empresa_id
   WHERE m.profissional_id = p_prof AND p.equipe_fechada LIMIT 1
$$;

-- A empresa pode ver/convidar este recreador? Equipe fechada: só a dona. Senão: rede ligada ou equipe dela.
CREATE OR REPLACE FUNCTION public.visivel_para(p_empresa UUID, p_prof UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT x.dona = p_empresa FROM (SELECT public.exclusivo_de(p_prof) AS dona) x WHERE x.dona IS NOT NULL),
    EXISTS (SELECT 1 FROM equipe_membros m WHERE m.empresa_id = p_empresa AND m.profissional_id = p_prof)
      OR COALESCE((SELECT disponivel_rede FROM profissionais WHERE id = p_prof), FALSE)
  )
$$;

-- Convites automáticos e manuais passam a respeitar a equipe fechada.
CREATE OR REPLACE FUNCTION public.convidar_elegiveis(p_evento uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE e eventos%ROWTYPE; n INTEGER;
BEGIN
    SELECT * INTO e FROM eventos WHERE id = p_evento;
    IF NOT FOUND OR e.status IN ('cancelado', 'finalizado') THEN RETURN 0; END IF;
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convidar_evento(p_evento uuid, p_favoritos_horas integer DEFAULT NULL::integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    e eventos%ROWTYPE;
    n INTEGER;
    v_abre TIMESTAMPTZ;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento FOR UPDATE;
    IF e.status = 'cancelado' THEN RETURN 0; END IF;

    IF p_favoritos_horas IS NOT NULL AND e.abrir_rede_em IS NULL
       AND NOT EXISTS (SELECT 1 FROM convites_escala WHERE evento_id = e.id) THEN
        IF p_favoritos_horas NOT BETWEEN 1 AND 168 THEN RAISE EXCEPTION 'JANELA_INVALIDA'; END IF;
        v_abre := LEAST(NOW() + make_interval(hours => p_favoritos_horas),
                        ((e.data_evento + e.hora_inicio) AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '12 hours');
        IF v_abre > NOW() AND EXISTS (SELECT 1 FROM empresa_recreador_notas WHERE empresa_id = e.proprietario_id AND favorito) THEN
            UPDATE eventos SET abrir_rede_em = v_abre WHERE id = e.id;
            e.abrir_rede_em := v_abre;
        END IF;
    END IF;

    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
     WHERE pr.status = 'ativo' AND pr.user_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convidar_para_eventos_abertos(p_prof uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n INTEGER;
BEGIN
    INSERT INTO convites_escala (evento_id, profissional_id, status, talento)
    SELECT e.id, pr.id, 'pendente', public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE)
      FROM profissionais pr
      JOIN eventos e
        ON e.status IN ('aberto', 'preenchido')
       AND (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
           > (NOW() AT TIME ZONE 'America/Sao_Paulo')
       AND EXISTS (SELECT 1 FROM evento_vagas v WHERE v.evento_id = e.id AND v.talento = ANY(pr.especialidades))
       AND public.visivel_para(e.proprietario_id, pr.id)
       AND (NOT public.rede_fechada(e.id) OR public.eh_favorito(e.proprietario_id, pr.id))
     WHERE pr.id = p_prof AND pr.user_id IS NOT NULL AND pr.status = 'ativo'
    ON CONFLICT (evento_id, profissional_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.convidar_recreador(p_evento uuid, p_prof uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    e eventos%ROWTYPE;
    pr profissionais%ROWTYPE;
    c convites_escala%ROWTYPE;
    v_tal TEXT;
BEGIN
    IF NOT public.evento_e_meu(p_evento) THEN RAISE EXCEPTION 'EVENTO_NAO_ENCONTRADO'; END IF;
    SELECT * INTO e FROM eventos WHERE id = p_evento FOR UPDATE;
    IF e.status IN ('cancelado', 'finalizado')
       OR (e.data_evento + e.hora_fim + CASE WHEN e.hora_fim <= e.hora_inicio THEN INTERVAL '1 day' ELSE INTERVAL '0' END)
          < (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        RAISE EXCEPTION 'EVENTO_PASSADO';
    END IF;
    SELECT * INTO pr FROM profissionais WHERE id = p_prof;
    IF NOT FOUND OR NOT (public.ja_trabalhou_com(auth.uid(), p_prof) OR public.na_minha_equipe(p_prof)) THEN
        RAISE EXCEPTION 'RECREADOR_NAO_ENCONTRADO';
    END IF;
    IF pr.status <> 'ativo' OR pr.user_id IS NULL
       OR NOT public.visivel_para(auth.uid(), p_prof) THEN
        RAISE EXCEPTION 'RECREADOR_INDISPONIVEL';
    END IF;
    v_tal := public.escolher_vaga(e.id, pr.especialidades, NULL, FALSE);
    IF v_tal IS NULL THEN RAISE EXCEPTION 'SEM_TALENTO_DA_VAGA'; END IF;

    SELECT * INTO c FROM convites_escala WHERE evento_id = e.id AND profissional_id = p_prof;
    IF NOT FOUND THEN
        INSERT INTO convites_escala (evento_id, profissional_id, status, talento) VALUES (e.id, p_prof, 'pendente', v_tal);
        RETURN 'convidado';
    ELSIF c.status IN ('removido', 'desistiu', 'recusado') THEN
        UPDATE convites_escala
           SET status = 'pendente', respondido_em = NULL, talento = v_tal,
               aviso = 'A empresa chamou você de novo para este evento.'
         WHERE id = c.id;
        RETURN 'convidado';
    END IF;
    RETURN 'ja_convidado';
END;
$function$;

CREATE OR REPLACE FUNCTION public.posso_convidar(p_prof uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.sou_proprietario() AND EXISTS (
    SELECT 1 FROM profissionais pr WHERE pr.id = p_prof AND public.visivel_para(auth.uid(), pr.id)
  )
$function$;

-- Perfil (e avaliações) de recreador de equipe fechada: só a empresa dona. "Já convidei antes" não basta mais.
CREATE OR REPLACE FUNCTION public.posso_ver_perfil(p_prof uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT public.sou_proprietario() AND EXISTS (
        SELECT 1 FROM profissionais pr
         WHERE pr.id = p_prof AND pr.user_id IS NOT NULL
           AND (public.visivel_para(auth.uid(), pr.id)
                OR (public.exclusivo_de(pr.id) IS NULL
                    AND EXISTS (SELECT 1 FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
                                 WHERE c.profissional_id = pr.id AND e.proprietario_id = auth.uid())))
    )
$function$;

DROP POLICY IF EXISTS prof_visiveis_empresa ON public.profissionais;
CREATE POLICY prof_visiveis_empresa ON public.profissionais FOR SELECT
  USING (public.sou_proprietario() AND (public.na_minha_equipe(id)
         OR (public.convidei_recreador(id) AND public.exclusivo_de(id) IS NULL)));

-- "Já trabalharam comigo": só marca como convidável quem a empresa pode mesmo convidar.
CREATE OR REPLACE FUNCTION public.meu_historico_recreadores()
RETURNS TABLE(profissional_id uuid, nome text, especialidades text[], telefone text, eventos integer, ultimo_evento date, ultimo_titulo text, favorito boolean, nota text, da_minha_equipe boolean, convidavel boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    RETURN QUERY
    SELECT pr.id, pr.nome::text, pr.especialidades,
           CASE WHEN public.na_minha_equipe(pr.id) OR h.proximo THEN pr.telefone::text END,
           h.qtd, h.ultimo, h.titulo,
           COALESCE(n.favorito, FALSE), n.nota,
           public.na_minha_equipe(pr.id),
           (pr.status = 'ativo' AND pr.user_id IS NOT NULL AND public.visivel_para(auth.uid(), pr.id))
      FROM (
        SELECT c.profissional_id AS pid,
               COUNT(*)::int AS qtd,
               MAX(e.data_evento) AS ultimo,
               (ARRAY_AGG(e.titulo::text ORDER BY e.data_evento DESC, e.hora_inicio DESC))[1] AS titulo,
               BOOL_OR(e.data_evento >= public.hoje_br()) AS proximo
          FROM convites_escala c JOIN eventos e ON e.id = c.evento_id
         WHERE e.proprietario_id = auth.uid() AND c.status = 'confirmado' AND e.status <> 'cancelado'
         GROUP BY c.profissional_id
      ) h
      JOIN profissionais pr ON pr.id = h.pid
      LEFT JOIN empresa_recreador_notas n ON n.empresa_id = auth.uid() AND n.profissional_id = pr.id
     ORDER BY COALESCE(n.favorito, FALSE) DESC, h.ultimo DESC, pr.nome;
END;
$function$;

-- Entrar na equipe: equipe fechada não aceita quem já está em outra equipe, e quem está em equipe fechada não entra em outra.
CREATE OR REPLACE FUNCTION public.entrar_na_equipe(p_empresa uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
    v_prof UUID := public.meu_profissional_id();
    v_nome TEXT := public.nome_empresa_convite(p_empresa);
    v_fechada BOOLEAN := COALESCE((SELECT equipe_fechada FROM perfis WHERE id = p_empresa), FALSE);
    v_dona UUID;
BEGIN
    IF v_prof IS NULL THEN RAISE EXCEPTION 'SO_RECREADOR'; END IF;
    IF v_nome IS NULL THEN RAISE EXCEPTION 'EMPRESA_NAO_ENCONTRADA'; END IF;
    v_dona := public.exclusivo_de(v_prof);
    IF v_dona IS NOT NULL AND v_dona <> p_empresa THEN RAISE EXCEPTION 'EQUIPE_FECHADA_OUTRA'; END IF;
    IF v_fechada AND EXISTS (SELECT 1 FROM equipe_membros WHERE profissional_id = v_prof AND empresa_id <> p_empresa) THEN
        RAISE EXCEPTION 'JA_EM_OUTRA_EQUIPE';
    END IF;
    INSERT INTO equipe_membros (empresa_id, profissional_id) VALUES (p_empresa, v_prof)
    ON CONFLICT DO NOTHING;
    UPDATE profissionais SET empresa_id = p_empresa WHERE id = v_prof AND empresa_id IS NULL;
    RETURN v_nome;
END;
$function$;

-- Entrou numa equipe fechada (pelo link ou no cadastro): sai da rede aberta. Roda antes do trigger de convites ("a" < "c").
CREATE OR REPLACE FUNCTION public.trg_equipe_a_fechada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF COALESCE((SELECT equipe_fechada FROM perfis WHERE id = NEW.empresa_id), FALSE) THEN
        UPDATE profissionais SET disponivel_rede = FALSE WHERE id = NEW.profissional_id;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_equipe_a_fechada ON public.equipe_membros;
CREATE TRIGGER trg_equipe_a_fechada AFTER INSERT ON public.equipe_membros
  FOR EACH ROW EXECUTE FUNCTION public.trg_equipe_a_fechada();

-- Sair de equipe fechada: continua privado (não vira visível para a rede sem querer).
CREATE OR REPLACE FUNCTION public.sair_da_equipe(p_empresa uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_prof UUID := public.meu_profissional_id();
BEGIN
    DELETE FROM equipe_membros WHERE empresa_id = p_empresa AND profissional_id = v_prof;
    UPDATE profissionais
       SET empresa_id = (SELECT empresa_id FROM equipe_membros WHERE profissional_id = v_prof ORDER BY criado_em LIMIT 1),
           disponivel_rede = CASE WHEN COALESCE((SELECT equipe_fechada FROM perfis WHERE id = p_empresa), FALSE)
                                  THEN FALSE ELSE disponivel_rede END
     WHERE id = v_prof AND (empresa_id = p_empresa OR COALESCE((SELECT equipe_fechada FROM perfis WHERE id = p_empresa), FALSE));
END;
$function$;

-- Empresa: ler e mudar a própria equipe fechada.
CREATE OR REPLACE FUNCTION public.minha_equipe_fechada()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT equipe_fechada FROM perfis WHERE id = auth.uid() AND tipo = 'proprietario'), FALSE)
$$;

CREATE OR REPLACE FUNCTION public.definir_equipe_fechada(p_fechada BOOLEAN)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.sou_proprietario() THEN RAISE EXCEPTION 'Apenas empresas'; END IF;
    IF p_fechada AND EXISTS (SELECT 1 FROM equipe_membros m
                              WHERE m.empresa_id = auth.uid()
                                AND EXISTS (SELECT 1 FROM equipe_membros o WHERE o.profissional_id = m.profissional_id AND o.empresa_id <> auth.uid())) THEN
        RAISE EXCEPTION 'MEMBROS_EM_OUTRAS_EQUIPES';
    END IF;
    UPDATE perfis SET equipe_fechada = p_fechada WHERE id = auth.uid();
    IF p_fechada THEN
        UPDATE profissionais SET disponivel_rede = FALSE
         WHERE id IN (SELECT profissional_id FROM equipe_membros WHERE empresa_id = auth.uid());
    END IF;
END;
$$;

-- Tela de cadastro por link (visitante sem login): só diz se a equipe é fechada.
CREATE OR REPLACE FUNCTION public.equipe_fechada_convite(p_empresa UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT equipe_fechada FROM perfis WHERE id = p_empresa AND tipo = 'proprietario'), FALSE)
$$;

-- Recreador: o cadastro e a lista de equipes informam a equipe fechada (aviso na tela).
DROP FUNCTION IF EXISTS public.meu_cadastro();
CREATE FUNCTION public.meu_cadastro()
RETURNS TABLE(id uuid, nome text, email text, telefone text, pix_chave text, especialidades text[], status text, disponivel_rede boolean, tem_empresa boolean, equipe_fechada boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT p.id, p.nome::text, p.email::text, p.telefone::text, p.pix_chave::text, p.especialidades,
           p.status::text, p.disponivel_rede,
           EXISTS (SELECT 1 FROM equipe_membros m WHERE m.profissional_id = p.id),
           public.exclusivo_de(p.id) IS NOT NULL
      FROM profissionais p WHERE p.user_id = auth.uid()
$$;

DROP FUNCTION IF EXISTS public.minhas_equipes();
CREATE FUNCTION public.minhas_equipes()
RETURNS TABLE(empresa_id uuid, empresa_nome text, fechada boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT m.empresa_id, COALESCE(p.empresa_nome, p.nome)::text, p.equipe_fechada
    FROM equipe_membros m JOIN perfis p ON p.id = m.empresa_id
   WHERE m.profissional_id = public.meu_profissional_id()
   ORDER BY 2
$$;

-- Permissões (padrão do projeto: só logado; o cadastro por link é aberto a visitantes).
REVOKE EXECUTE ON FUNCTION public.exclusivo_de(UUID), public.visivel_para(UUID, UUID),
  public.minha_equipe_fechada(), public.definir_equipe_fechada(BOOLEAN),
  public.meu_cadastro(), public.minhas_equipes() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.exclusivo_de(UUID), public.visivel_para(UUID, UUID),
  public.minha_equipe_fechada(), public.definir_equipe_fechada(BOOLEAN),
  public.meu_cadastro(), public.minhas_equipes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.equipe_fechada_convite(UUID) TO anon, authenticated;
