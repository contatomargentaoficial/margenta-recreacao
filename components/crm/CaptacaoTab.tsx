'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Copy, Download, ExternalLink, Link2, PauseCircle, PlayCircle, QrCode } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { linkPedido, mensagemErroCrm, slugDaEmpresa, type Cliente, type Negocio } from '@/lib/crm';

interface Pagina { slug: string; ativa: boolean }

/** Aba "Captação": o link e o QR code da página onde o cliente pede orçamento sozinho. */
export function CaptacaoTab({ empresaId, empresa, clientes, negocios, somenteLeitura }: {
  empresaId: string; empresa: string; clientes: Cliente[]; negocios: Negocio[]; somenteLeitura: boolean;
}) {
  const [pagina, setPagina] = useState<Pagina | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [qr, setQr] = useState('');
  const origem = typeof window !== 'undefined' ? window.location.origin : '';

  const buscar = useCallback(async (): Promise<Pagina | null> => {
    const { data } = await supabase.from('crm_pagina_pedido').select('slug, ativa').eq('empresa_id', empresaId).maybeSingle();
    if (data) return data as Pagina;
    if (somenteLeitura) return null;
    // Primeira vez: cria o endereço a partir do nome da empresa (com número se já existir igual).
    const base = slugDaEmpresa(empresa);
    for (let i = 0; i < 6; i++) {
      const slug = i === 0 ? base : `${base.slice(0, 44)}-${Math.floor(100 + Math.random() * 900)}`;
      const { error } = await supabase.from('crm_pagina_pedido').insert({ empresa_id: empresaId, slug });
      if (!error) return { slug, ativa: true };
      if (error.code !== '23505') { toast.error(mensagemErroCrm(error, 'Não foi possível criar a sua página de pedidos.')); return null; }
      const { data: ja } = await supabase.from('crm_pagina_pedido').select('slug, ativa').eq('empresa_id', empresaId).maybeSingle();
      if (ja) return ja as Pagina;
    }
    return null;
  }, [empresaId, empresa, somenteLeitura]);

  useEffect(() => {
    let vivo = true;
    buscar().then(p => { if (vivo) { setPagina(p); setCarregando(false); } });
    return () => { vivo = false; };
  }, [buscar]);

  useEffect(() => {
    if (!pagina) return;
    QRCode.toDataURL(linkPedido(origem, pagina.slug, 'qr'), { width: 512, margin: 2, errorCorrectionLevel: 'M' }).then(setQr, () => setQr(''));
  }, [pagina, origem]);

  const stats = useMemo(() => {
    const porCliente = new Map(clientes.map(c => [c.id, c.origem]));
    const dosLinks = negocios.filter(n => { const o = porCliente.get(n.cliente_id); return o === 'link_empresa' || o === 'qr_code'; });
    return { pedidos: dosLinks.length, fechados: dosLinks.filter(n => n.status === 'fechado' || n.status === 'realizado').length };
  }, [clientes, negocios]);

  if (carregando) return <p className="text-gray-500">Carregando…</p>;
  if (!pagina) {
    return <Card className="p-6 text-gray-700">Sua página de pedidos aparece aqui depois que a mensalidade for regularizada.</Card>;
  }

  const link = linkPedido(origem, pagina.slug);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado. Cole na bio do Instagram ou no WhatsApp.'); }
    catch { toast.error('Não consegui copiar. Selecione o link e copie à mão.'); }
  };
  const alternar = async () => {
    const { error } = await supabase.from('crm_pagina_pedido').update({ ativa: !pagina.ativa }).eq('empresa_id', empresaId);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível mudar.')); return; }
    setPagina({ ...pagina, ativa: !pagina.ativa });
    toast.success(pagina.ativa ? 'Página pausada. O link mostra indisponível.' : 'Página ativa de novo.');
  };

  return (
    <div className="space-y-4" data-testid="captacao">
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Página para o cliente pedir orçamento</h2>
          <p className="mt-1 text-gray-700">
            Coloque este link na bio do Instagram e no WhatsApp Business. O cliente preenche em um minuto e o pedido cai no seu funil
            como <strong>Novo contato</strong>, com um selo de &quot;novo pedido&quot;.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link2 className="w-5 h-5 shrink-0 text-indigo-600" aria-hidden />
          <input readOnly aria-label="Link da página de pedidos" data-testid="captacao-link" value={link} onFocus={e => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800" />
          <Button size="sm" onClick={copiar} data-testid="captacao-copiar"><Copy className="w-4 h-4" /> Copiar link</Button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <ExternalLink className="w-4 h-4" /> Ver como o cliente vê
          </a>
        </div>
        <p className="flex items-center gap-2 text-sm">
          <span data-testid="captacao-status" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${pagina.ativa ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{pagina.ativa ? 'Recebendo pedidos' : 'Pausada'}</span>
          {!somenteLeitura && (
            <button onClick={alternar} data-testid="captacao-alternar" className="inline-flex items-center gap-1 font-semibold text-indigo-700 underline">
              {pagina.ativa ? <><PauseCircle className="w-4 h-4" /> Pausar</> : <><PlayCircle className="w-4 h-4" /> Reativar</>}
            </button>
          )}
        </p>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- QR gerado no navegador (data URL) */}
          {qr ? <img src={qr} alt="QR code da sua página de pedidos" width={160} height={160} className="rounded-xl border border-gray-200 bg-white" data-testid="captacao-qr" /> : <QrCode className="w-16 h-16 text-gray-300" aria-hidden />}
          <div className="min-w-0 flex-1 space-y-2">
            <h3 className="font-bold text-gray-900">QR code para imprimir</h3>
            <p className="text-sm text-gray-700">Ponha em cartão de visita, banner, camiseta ou no buffet parceiro. Quem escanear cai na mesma página, e o pedido entra com a origem &quot;QR code&quot;.</p>
            {qr && <a href={qr} download={`qr-pedido-${pagina.slug}.png`} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><Download className="w-4 h-4" /> Baixar imagem</a>}
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="font-bold text-gray-900">Resultado</h3>
        <p className="mt-1 text-gray-700" data-testid="captacao-resultado">
          {stats.pedidos === 0 ? 'Nenhum pedido chegou pela página ainda.' : `${stats.pedidos} pedido(s) chegaram pela página e ${stats.fechados} viraram festa fechada.`}
        </p>
      </Card>
    </div>
  );
}
