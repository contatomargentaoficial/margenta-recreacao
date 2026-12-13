-- ========================================================
-- MARGENTA RECREAÇÃO - ADIAR EVENTO DO DIA NO TESTE GRÁTIS
-- Idempotente. Antes: no teste grátis não dava para trocar a data de um evento de HOJE,
-- mesmo que ainda não tivesse começado (ex.: hoje 23:00). Agora só trava quando o evento
-- JÁ COMEÇOU (aí seria "reciclar" evento que aconteceu). Resto da função: igual à 20261214.
-- ========================================================

CREATE OR REPLACE FUNCTION public.trg_evento_antes_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_status_plano TEXT;
    n INTEGER;
BEGIN
    IF auth.uid() IS NOT NULL AND COALESCE(current_setting('margenta.vagas', TRUE), '') <> 'on'
       AND (NEW.talentos_exigidos IS DISTINCT FROM OLD.talentos_exigidos
            OR NEW.vagas_totais IS DISTINCT FROM OLD.vagas_totais
            OR NEW.perfil_exigido IS DISTINCT FROM OLD.perfil_exigido) THEN
        RAISE EXCEPTION 'USE_VAGAS_POR_TALENTO'
          USING HINT = 'Atualize a página: as vagas agora são definidas por talento.';
    END IF;

    IF NEW.data_evento IS DISTINCT FROM OLD.data_evento
       AND (OLD.data_evento + OLD.hora_inicio) <= (NOW() AT TIME ZONE 'America/Sao_Paulo') THEN
        SELECT status INTO v_status_plano FROM assinaturas WHERE empresa_id = OLD.proprietario_id;
        IF COALESCE(v_status_plano, 'teste') <> 'ativa' THEN
            RAISE EXCEPTION 'PLANO_TROCA_DATA'
              USING HINT = 'Este evento já aconteceu. No teste grátis ou com pagamento em atraso, assine para criar outro evento.';
        END IF;
    END IF;

    IF OLD.status = 'cancelado' AND (
         NEW.status <> 'cancelado'
         OR (NEW.titulo, NEW.cliente, NEW.data_evento, NEW.hora_inicio, NEW.hora_fim, NEW.localizacao,
             NEW.valor_cache, NEW.vagas_totais, NEW.observacoes, NEW.contato_local, NEW.pagamento_info,
             NEW.talentos_exigidos)
            IS DISTINCT FROM
            (OLD.titulo, OLD.cliente, OLD.data_evento, OLD.hora_inicio, OLD.hora_fim, OLD.localizacao,
             OLD.valor_cache, OLD.vagas_totais, OLD.observacoes, OLD.contato_local, OLD.pagamento_info,
             OLD.talentos_exigidos)) THEN
        RAISE EXCEPTION 'EVENTO_CANCELADO' USING HINT = 'Evento cancelado não pode ser alterado. Crie um novo.';
    END IF;

    IF NEW.vagas_totais IS NULL OR NEW.vagas_totais < 1 THEN
        RAISE EXCEPTION 'VAGAS_INVALIDAS' USING HINT = 'O evento precisa de pelo menos 1 vaga.';
    END IF;

    SELECT COUNT(*)::int INTO n FROM convites_escala WHERE evento_id = NEW.id AND status = 'confirmado';
    IF NEW.vagas_totais < n AND NEW.vagas_totais IS DISTINCT FROM OLD.vagas_totais THEN
        RAISE EXCEPTION 'VAGAS_MENOR_QUE_CONFIRMADOS'
          USING HINT = 'Já há mais confirmados do que essas vagas. Tire alguém da escala antes.';
    END IF;
    NEW.vagas_confirmadas := n;
    IF NEW.status NOT IN ('cancelado', 'finalizado') THEN
        NEW.status := CASE WHEN n >= NEW.vagas_totais THEN 'preenchido' ELSE 'aberto' END;
    END IF;
    RETURN NEW;
END;
$$;
