'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Clock, Link2, MessageCircle, Power, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { formatDateBR, linkWhatsApp, telefoneWhatsApp } from '@/lib/utils';
import { mensagemErroCrm, type Cliente, type Filho, type Negocio } from '@/lib/crm';
import {
  ESTADO_TEXTO, FORM_INFO, coletaForm, TIPOS_FORM, estadoForm, linkFormulario, mensagemFormulario, rotuloConflito, valorAtual, valorMostrar,
  type EstadoForm, type Formulario, type TipoForm,
} from '@/lib/formularios';
import { Modal } from './Modal';

const COR_ESTADO: Record<EstadoForm, string> = {
  sem_link: 'bg-gray-100 text-gray-700', aguardando: 'bg-amber-100 text-amber-800', respondido: 'bg-emerald-100 text-emerald-800',
  expirado: 'bg-rose-100 text-rose-800', desligado: 'bg-gray-200 text-gray-700',
};

/** Formulários por link da festa: copiar link, mensagem de WhatsApp, respondido/aguardando e conferência das respostas. */
export function FormFormularios({ negocio, cliente, empresa, formularios, filhos, somenteLeitura, onClose, onSalvo }: {
  negocio: Negocio; cliente: Cliente; empresa: string; formularios: Formulario[]; filhos: Filho[]; somenteLeitura: boolean; onClose: () => void; onSalvo: () => void;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const wa = telefoneWhatsApp(cliente.telefone);
  const porTipo = (t: TipoForm) => formularios.find(f => f.tipo === t);

  /** Cria o formulário (uma vez por festa) e devolve o link completo. */
  const garantirLink = async (tipo: TipoForm): Promise<string | null> => {
    const { data, error } = await supabase.rpc('formulario_link', { p_negocio: negocio.id, p_tipo: tipo });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível criar o link.')); return null; }
    const d = data as { token: string; link_ativo: boolean; expira_em: string };
    if (!d.link_ativo) { toast.error('O link está desligado. Religue para usar.'); return null; }
    if (new Date(d.expira_em).getTime() <= new Date().getTime()) { toast.error('O link expirou. Renove o prazo para usar.'); return null; }
    return linkFormulario(window.location.origin, d.token);
  };

  const copiar = async (tipo: TipoForm) => {
    setOcupado(tipo);
    const l = await garantirLink(tipo);
    setOcupado(null);
    onSalvo();
    if (!l) return;
    try { await navigator.clipboard.writeText(l); toast.success('Link copiado. Cole no WhatsApp ou onde quiser.'); }
    catch { toast.error('Não consegui copiar. Use o botão de WhatsApp.'); }
  };
  const enviarWhatsApp = async (tipo: TipoForm) => {
    // Abre a aba já no clique (senão o navegador bloqueia) e preenche o endereço depois.
    const aba = window.open('', '_blank');
    setOcupado(tipo);
    const l = await garantirLink(tipo);
    setOcupado(null);
    onSalvo();
    if (!l) { aba?.close(); return; }
    const url = linkWhatsApp(mensagemFormulario(tipo, negocio, cliente, empresa, l), cliente.telefone);
    if (aba) aba.location.replace(url); else window.open(url, '_blank');
  };
  const alternar = async (f: Formulario) => {
    const { error } = await supabase.from('crm_formularios').update({ link_ativo: !f.link_ativo }).eq('id', f.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível mudar o link.')); return; }
    toast.success(f.link_ativo ? 'Link desligado: ninguém consegue mais abrir.' : 'Link religado.');
    onSalvo();
  };
  const renovar = async (f: Formulario) => {
    const { error } = await supabase.from('crm_formularios').update({ link_ativo: true, expira_em: new Date(Date.now() + 30 * 86_400_000).toISOString() }).eq('id', f.id);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível renovar.')); return; }
    toast.success('Link renovado por mais 30 dias.');
    onSalvo();
  };
  const decidir = async (f: Formulario, campo: string, aceitar: boolean) => {
    const { error } = await supabase.rpc('formulario_resolver', { p_formulario: f.id, p_campo: campo, p_aceitar: aceitar });
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar a decisão.')); return; }
    toast.success(aceitar ? 'Usei a resposta do cliente.' : 'Mantive o que você tinha.');
    onSalvo();
  };

  return (
    <Modal titulo={`Formulários: ${negocio.titulo}`} onClose={onClose} largo>
      <div className="space-y-4" data-testid="form-formularios">
        <p className="text-sm text-gray-600">
          {cliente.nome}{negocio.data_evento ? ` · ${formatDateBR(negocio.data_evento)}` : ''}. O cliente abre o link sem login. O que ele responde vai para a ficha; se você já tinha preenchido um campo, nada é sobrescrito: você confere aqui.
        </p>
        {TIPOS_FORM.map(tipo => {
          const f = porTipo(tipo);
          const estado = estadoForm(f);
          const info = FORM_INFO[tipo];
          const conflitos = f ? Object.entries(f.conflitos ?? {}) : [];
          const respostas = f?.respostas ?? [];
          return (
            <section key={tipo} className="rounded-xl border border-gray-200 p-4 space-y-3" data-testid={`form-${tipo}`} data-estado={estado}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-gray-900">{info.titulo}</h3>
                <span data-testid={`form-${tipo}-selo`} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR_ESTADO[estado]}`}>{ESTADO_TEXTO[estado]}</span>
                {f && f.abertos > 0 && estado !== 'respondido' && <span className="text-xs text-gray-500">aberto {f.abertos}x</span>}
              </div>
              <p className="text-sm text-gray-600"><strong>O que é coletado:</strong> {coletaForm(tipo, negocio.segmento)}</p>
              <p className="flex items-center gap-1 text-xs text-gray-500"><Clock className="w-3 h-3" aria-hidden />{info.quando}{f ? ` Link válido até ${formatDateBR(f.expira_em.slice(0, 10))}.` : ''}</p>

              {!somenteLeitura && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" disabled={ocupado === tipo} onClick={() => copiar(tipo)} data-testid={`form-${tipo}-copiar`}><Link2 className="w-4 h-4" /> Copiar link</Button>
                  {(tipo !== 'monitor' ? wa : true) && (
                    <Button type="button" size="sm" variant="success" disabled={ocupado === tipo} onClick={() => enviarWhatsApp(tipo)} data-testid={`form-${tipo}-whatsapp`}>
                      <MessageCircle className="w-4 h-4" /> {tipo === 'monitor' ? 'Mensagem para a equipe' : 'Mensagem de WhatsApp'}
                    </Button>
                  )}
                  {f && estado !== 'respondido' && (estado === 'expirado' || estado === 'desligado') && (
                    <Button type="button" size="sm" variant="outline" onClick={() => renovar(f)} data-testid={`form-${tipo}-renovar`}><RefreshCw className="w-4 h-4" /> Renovar link</Button>
                  )}
                  {f && estado === 'aguardando' && (
                    <Button type="button" size="sm" variant="outline" onClick={() => alternar(f)} data-testid={`form-${tipo}-desligar`}><Power className="w-4 h-4" /> Desligar link</Button>
                  )}
                  {f && tipo === 'monitor' && estado === 'respondido' && (
                    <Button type="button" size="sm" variant="outline" onClick={() => renovar(f)}><RefreshCw className="w-4 h-4" /> Renovar prazo</Button>
                  )}
                </div>
              )}

              {respostas.length > 0 && (
                <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-2" data-testid={`form-${tipo}-respostas`}>
                  <p className="font-semibold text-gray-800">Respondido{f?.respondido_em ? ` em ${formatDateBR(f.respondido_em.slice(0, 10))}` : ''}</p>
                  {tipo === 'pos_sinal' && <p className="text-gray-700">Os dados foram para a ficha do cliente e da festa (só os campos que estavam vazios).</p>}
                  {tipo === 'pos_festa' && respostas.map((r, i) => (
                    <p key={i} className="text-gray-700">Nota {String(r.nota)}/5{r.gostou ? ` · Gostou: ${String(r.gostou)}` : ''}{r.melhorar ? ` · Melhorar: ${String(r.melhorar)}` : ''}</p>
                  ))}
                  {tipo === 'monitor' && respostas.map((r, i) => (
                    <p key={i} className="text-gray-700">{String(r.nome ?? 'Equipe')}: {[r.correu, r.melhorar].filter(Boolean).map(String).join(' · ')}</p>
                  ))}
                </div>
              )}

              {f && conflitos.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-3" data-testid={`form-${tipo}-conflitos`}>
                  <p className="text-sm font-semibold text-amber-900">O cliente respondeu diferente do que você já tinha. Nada foi sobrescrito. Qual vale?</p>
                  {conflitos.map(([campo, novo]) => (
                    <div key={campo} className="text-sm space-y-1" data-testid="conflito">
                      <p className="font-semibold text-gray-900">{rotuloConflito(campo, filhos)}</p>
                      <p className="text-gray-700">Seu: <strong>{valorMostrar(campo, valorAtual(campo, negocio, cliente, filhos))}</strong></p>
                      <p className="text-gray-700">Cliente: <strong>{valorMostrar(campo, novo)}</strong></p>
                      {!somenteLeitura && (
                        <div className="flex gap-2">
                          <Button type="button" size="sm" onClick={() => decidir(f, campo, true)} data-testid="conflito-usar">Usar o do cliente</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => decidir(f, campo, false)} data-testid="conflito-manter">Manter o meu</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
        <p className="text-xs text-gray-500">LGPD: cada formulário mostra ao cliente o que é coletado e para quê. Só a sua empresa lê as respostas. Você pode desligar um link a qualquer momento.</p>
      </div>
    </Modal>
  );
}
