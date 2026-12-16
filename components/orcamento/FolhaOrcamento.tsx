import { formatCurrencyBR, formatDateBR } from '@/lib/utils';
import { qtdTexto, type ItemOrcamento } from '@/lib/orcamento';
import { contatosDa, corDoTexto, corValida, urlLogo, type Marca } from '@/lib/marca';
import type { Cliente, Negocio } from '@/lib/crm';

export interface DadosFolha {
  negocio: Pick<Negocio, 'id' | 'titulo' | 'data_evento' | 'horario' | 'horario_fim' | 'local' | 'criancas' | 'tema' | 'condicao_pagto'>;
  itens: ItemOrcamento[]; desconto: number; sinal: number; validade: string | null; observacoes: string;
}

/** Folha do orçamento para imprimir ou salvar em PDF. Só texto e logo da empresa: nada de cláusula jurídica. */
export function FolhaOrcamento({ empresa: empresaCadastro, cliente, marca, d, total, sub }: {
  empresa: string; cliente: Pick<Cliente, 'nome'>; marca: Marca | null; d: DadosFolha; total: number; sub: number;
}) {
  const cor = corValida(marca?.cor);
  const texto = corDoTexto(cor);
  const logo = urlLogo(marca?.logo_path);
  const n = d.negocio;
  const numero = n.id.replace(/-/g, '').slice(0, 6).toUpperCase();
  const quando = [n.data_evento && formatDateBR(n.data_evento), n.horario && `${n.horario.slice(0, 5)}${n.horario_fim ? ` às ${n.horario_fim.slice(0, 5)}` : ''}`].filter(Boolean).join(' · ');
  const detalhes: [string, string][] = ([['Quando', quando], ['Onde', n.local?.trim() ?? ''], ['Convidados', n.criancas ? `${n.criancas} crianças` : ''], ['Tema', n.tema?.trim() ?? '']] as [string, string][]).filter(([, v]) => v);
  const contatos = contatosDa(marca);
  const rodape = marca?.rodape?.trim();

  const empresa = marca?.nome?.trim() || empresaCadastro;
  return (
    <div id="folha-orcamento" style={{ fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', color: '#111827', maxWidth: 760, margin: '0 auto', fontSize: 14, lineHeight: 1.45 }}>
      <div style={{ background: cor, color: texto, padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 16, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
        {logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logo} alt="" style={{ height: 56, maxWidth: 160, objectFit: 'contain', background: 'rgba(255,255,255,0.92)', borderRadius: 8, padding: 4 }} />
          : null}
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: -0.3 }}>{empresa}</div>
          {contatos.length > 0 && <div style={{ fontSize: 12, opacity: 0.92 }}>{contatos.join('  ·  ')}</div>}
        </div>
        <div style={{ textAlign: 'right', fontSize: 12 }}>
          <div style={{ fontSize: 11, letterSpacing: 2, opacity: 0.9 }}>ORÇAMENTO</div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Nº {numero}</div>
          <div style={{ opacity: 0.92 }}>Emitido em {formatDateBR(new Date().toISOString().slice(0, 10))}</div>
        </div>
      </div>

      <div style={{ padding: '20px 24px 0' }}>
        <div style={{ fontSize: 12, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 1 }}>Preparado para</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{cliente.nome}</div>
        <div style={{ fontSize: 16, fontWeight: 600, marginTop: 10, color: cor }}>{n.titulo}</div>
        {detalhes.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 24px', marginTop: 8, fontSize: 13 }}>
            {detalhes.map(([k, v]) => <div key={k}><span style={{ color: '#6B7280' }}>{k}: </span><strong>{v}</strong></div>)}
          </div>
        )}

        <table style={{ width: '100%', borderCollapse: 'collapse', margin: '20px 0 8px' }}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${cor}`, textAlign: 'left', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: '#374151' }}>
              <th style={{ padding: '8px 6px' }}>Serviço</th><th style={{ padding: '8px 6px' }}>Qtd.</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Preço</th><th style={{ padding: '8px 6px', textAlign: 'right' }}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {d.itens.map((i, k) => (
              <tr key={k} style={{ borderBottom: '1px solid #E5E7EB', background: k % 2 ? '#F9FAFB' : 'transparent' }}>
                <td style={{ padding: '9px 6px' }}><strong>{i.nome}</strong><div style={{ color: '#6B7280', fontSize: 12 }}>{i.unidade}</div></td>
                <td style={{ padding: '9px 6px' }}>{qtdTexto(i.qtd)}</td>
                <td style={{ padding: '9px 6px', textAlign: 'right' }}>{formatCurrencyBR(i.preco)}</td>
                <td style={{ padding: '9px 6px', textAlign: 'right', fontWeight: 600 }}>{formatCurrencyBR(Math.round(i.preco * i.qtd * 100) / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginLeft: 'auto', width: 300, fontSize: 14 }}>
          {d.desconto > 0 && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}><span>Subtotal</span><span>{formatCurrencyBR(sub)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}><span>Desconto</span><span>-{formatCurrencyBR(d.desconto)}</span></div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: cor, color: texto, borderRadius: 8, padding: '10px 14px', marginTop: 4, fontSize: 18, fontWeight: 800, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
            <span>Total</span><span>{formatCurrencyBR(total)}</span>
          </div>
          {d.sinal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0' }}><span>Sinal para reservar a data</span><strong>{formatCurrencyBR(d.sinal)}</strong></div>}
        </div>

        {(n.condicao_pagto || d.validade) && (
          <div style={{ marginTop: 18, padding: '10px 14px', border: '1px solid #E5E7EB', borderRadius: 8, fontSize: 13 }}>
            {n.condicao_pagto && <div><span style={{ color: '#6B7280' }}>Forma de pagamento: </span><strong>{n.condicao_pagto}</strong></div>}
            {d.validade && <div><span style={{ color: '#6B7280' }}>Orçamento válido até: </span><strong>{formatDateBR(d.validade)}</strong></div>}
          </div>
        )}
        {d.observacoes.trim() && <div style={{ marginTop: 14, whiteSpace: 'pre-wrap', fontSize: 13 }}>{d.observacoes.trim()}</div>}
      </div>

      <div style={{ margin: '28px 24px 0', paddingTop: 12, borderTop: `3px solid ${cor}`, fontSize: 12, color: '#4B5563', textAlign: 'center' }}>
        {rodape && <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', marginBottom: 4, whiteSpace: 'pre-wrap' }}>{rodape}</div>}
        <div>{[empresa, marca?.documento?.trim(), marca?.endereco?.trim()].filter(Boolean).join('  ·  ')}</div>
        {contatos.length > 0 && <div>{contatos.join('  ·  ')}</div>}
      </div>
    </div>
  );
}
