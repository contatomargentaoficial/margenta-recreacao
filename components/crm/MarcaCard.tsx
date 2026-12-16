'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';
import { mensagemErroCrm } from '@/lib/crm';
import { subir } from '@/lib/arquivos';
import { BUCKET_LOGO, COR_PADRAO, contatosDa, corDoTexto, corValida, reduzirLogo, urlLogo, type Marca } from '@/lib/marca';

const campo = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900';
const vazia: Marca = { nome: null, logo_path: null, cor: COR_PADRAO, telefone: null, email: null, site: null, instagram: null, endereco: null, documento: null, rodape: null };

/** Marca da empresa: logo, cor e contatos que aparecem no orçamento (PDF e link do cliente). */
export function MarcaCard({ empresaId, empresa, marca, somenteLeitura, onSalvo }: {
  empresaId: string; empresa: string; marca: Marca | null; somenteLeitura: boolean; onSalvo: () => void;
}) {
  const [f, setF] = useState<Marca>(marca ?? vazia);
  const [enviando, setEnviando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const cor = corValida(f.cor);
  const set = (k: keyof Marca, v: string) => setF(x => ({ ...x, [k]: v }));

  const escolher = async (file: File | undefined) => {
    if (!file) return;
    setEnviando(true);
    try {
      const { blob, ext } = await reduzirLogo(file);
      const path = await subir(BUCKET_LOGO, empresaId, blob, ext);
      setF(x => ({ ...x, logo_path: path }));
      toast.success('Logo enviada. Toque em Salvar para valer no orçamento.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível enviar a logo.');
    } finally {
      setEnviando(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^#[0-9a-fA-F]{6}$/.test(f.cor)) { toast.error('Escolha uma cor válida.'); return; }
    const vazioNull = (s: string | null) => (s?.trim() ? s.trim() : null);
    setSalvando(true);
    const { error } = await supabase.from('crm_marca').upsert({
      empresa_id: empresaId, nome: vazioNull(f.nome), logo_path: f.logo_path, cor: f.cor, telefone: vazioNull(f.telefone), email: vazioNull(f.email), site: vazioNull(f.site),
      instagram: vazioNull(f.instagram), endereco: vazioNull(f.endereco), documento: vazioNull(f.documento), rodape: vazioNull(f.rodape),
      atualizado_em: new Date().toISOString(),
    });
    setSalvando(false);
    if (error) { toast.error(mensagemErroCrm(error, 'Não foi possível salvar a marca.')); return; }
    // Logo antiga sai do armazenamento (melhor esforço).
    if (marca?.logo_path && marca.logo_path !== f.logo_path) await supabase.storage.from(BUCKET_LOGO).remove([marca.logo_path]);
    toast.success('Marca salva. Os próximos orçamentos já saem com ela.');
    onSalvo();
  };

  const logo = urlLogo(f.logo_path);
  const nomeMostrado = (f.nome ?? '').trim() || empresa;
  return (
    <Card className="p-5" data-testid="marca-card">
      <h2 className="text-xl font-bold text-gray-900">Cadastro da empresa e marca do orçamento</h2>
      <p className="mt-1 text-gray-700">A logo, a cor e os contatos aparecem no orçamento impresso (PDF) e na página que o cliente abre pelo link.</p>

      <div className="mt-3 overflow-hidden rounded-xl border border-gray-200" aria-label="Prévia do cabeçalho do orçamento" data-testid="marca-previa">
        <div className="flex items-center gap-3 px-4 py-3" style={{ background: cor, color: corDoTexto(cor) }}>
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt="Logo da empresa" className="h-12 max-w-[9rem] rounded bg-white/90 object-contain p-1" data-testid="marca-logo" />
            : <span className="flex h-12 w-12 items-center justify-center rounded bg-white/20 text-xl font-black" aria-hidden>{empresa.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0"><p className="truncate text-lg font-black">{nomeMostrado}</p><p className="truncate text-xs opacity-90">{contatosDa(f).join(' · ') || 'Seus contatos aparecem aqui'}</p></div>
        </div>
      </div>

      <form onSubmit={salvar} className="mt-4 grid gap-3 sm:grid-cols-2">
        {!somenteLeitura && (
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
            <input ref={arquivo} id="marca-arquivo" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" data-testid="marca-arquivo" onChange={e => escolher(e.target.files?.[0])} />
            <Button type="button" variant="secondary" size="sm" isLoading={enviando} onClick={() => arquivo.current?.click()}><ImagePlus className="w-4 h-4" /> {f.logo_path ? 'Trocar a logo' : 'Enviar a logo'}</Button>
            {f.logo_path && <Button type="button" variant="secondary" size="sm" onClick={() => setF(x => ({ ...x, logo_path: null }))}>Tirar a logo</Button>}
            <span className="text-xs text-gray-500">PNG, JPG ou WebP. De preferência com fundo transparente.</span>
          </div>
        )}
        <div>
          <label htmlFor="marca-cor" className="mb-1 block text-sm font-semibold text-gray-700">Cor da marca</label>
          <div className="flex items-center gap-2">
            <input id="marca-cor" type="color" disabled={somenteLeitura} value={cor} onChange={e => set('cor', e.target.value)} className="h-10 w-14 cursor-pointer rounded border border-gray-200 bg-white p-1" />
            <input aria-label="Código da cor" className={campo} maxLength={7} disabled={somenteLeitura} value={f.cor} onChange={e => set('cor', e.target.value)} />
          </div>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="marca-nome" className="mb-1 block text-sm font-semibold text-gray-700">Nome da empresa no orçamento</label>
          <input id="marca-nome" className={campo} maxLength={80} placeholder={empresa} disabled={somenteLeitura} value={f.nome ?? ''} onChange={e => set('nome', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-telefone" className="mb-1 block text-sm font-semibold text-gray-700">Telefone / WhatsApp</label>
          <input id="marca-telefone" className={campo} maxLength={30} disabled={somenteLeitura} value={f.telefone ?? ''} onChange={e => set('telefone', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-email" className="mb-1 block text-sm font-semibold text-gray-700">E-mail</label>
          <input id="marca-email" className={campo} maxLength={80} disabled={somenteLeitura} value={f.email ?? ''} onChange={e => set('email', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-site" className="mb-1 block text-sm font-semibold text-gray-700">Site</label>
          <input id="marca-site" className={campo} maxLength={80} disabled={somenteLeitura} value={f.site ?? ''} onChange={e => set('site', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-instagram" className="mb-1 block text-sm font-semibold text-gray-700">Instagram</label>
          <input id="marca-instagram" className={campo} maxLength={40} placeholder="@suaempresa" disabled={somenteLeitura} value={f.instagram ?? ''} onChange={e => set('instagram', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-endereco" className="mb-1 block text-sm font-semibold text-gray-700">Endereço (opcional)</label>
          <input id="marca-endereco" className={campo} maxLength={120} disabled={somenteLeitura} value={f.endereco ?? ''} onChange={e => set('endereco', e.target.value)} />
        </div>
        <div>
          <label htmlFor="marca-documento" className="mb-1 block text-sm font-semibold text-gray-700">CNPJ ou CPF (opcional)</label>
          <input id="marca-documento" className={campo} maxLength={30} disabled={somenteLeitura} value={f.documento ?? ''} onChange={e => set('documento', e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="marca-rodape" className="mb-1 block text-sm font-semibold text-gray-700">Mensagem no rodapé (opcional)</label>
          <textarea id="marca-rodape" className={`${campo} min-h-16`} maxLength={300} placeholder="Ex.: Obrigado pela confiança! Vamos fazer uma festa inesquecível." disabled={somenteLeitura} value={f.rodape ?? ''} onChange={e => set('rodape', e.target.value)} />
        </div>
        {!somenteLeitura && <div className="sm:col-span-2"><Button type="submit" size="sm" isLoading={salvando} data-testid="marca-salvar">Salvar marca</Button></div>}
      </form>
    </Card>
  );
}
