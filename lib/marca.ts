import { supabase } from '@/lib/supabase';

/** Marca da empresa no orçamento: logo, cor e contatos que ela escolheu mostrar ao cliente. */
export interface Marca {
  nome: string | null; logo_path: string | null; cor: string;
  telefone: string | null; email: string | null; site: string | null; instagram: string | null;
  endereco: string | null; documento: string | null; rodape: string | null;
}
export const MARCA_COLUNAS = 'nome, logo_path, cor, telefone, email, site, instagram, endereco, documento, rodape';
export const COR_PADRAO = '#D6006F';
export const BUCKET_LOGO = 'logos-empresa';

export const urlLogo = (path: string | null | undefined): string | null =>
  path ? supabase.storage.from(BUCKET_LOGO).getPublicUrl(path).data.publicUrl : null;

export const corValida = (c: string | null | undefined) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : COR_PADRAO);

/** Branco ou quase preto, o que ler melhor em cima da cor da marca. */
export function corDoTexto(hex: string): string {
  const h = corValida(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#111827' : '#FFFFFF';
}

/** Contatos preenchidos, na ordem em que aparecem no cabeçalho e no rodapé. */
export function contatosDa(m: Marca | null | undefined): string[] {
  if (!m) return [];
  return [m.telefone, m.email, m.site, m.instagram].map(x => (x ?? '').trim()).filter(Boolean);
}

/** Reduz a logo para no máximo 600 px, mantendo a transparência do PNG/WebP. Limite do bucket: 1 MB. */
export async function reduzirLogo(arquivo: File, lado = 600): Promise<{ blob: Blob; ext: string }> {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Use uma imagem PNG, JPG ou WebP.');
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * escala));
  c.height = Math.max(1, Math.round(bmp.height * escala));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const png = arquivo.type !== 'image/jpeg';
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.9));
  if (!blob) throw new Error('Não foi possível ler a imagem.');
  if (blob.size > 1_000_000) throw new Error('A imagem ficou grande demais. Use uma logo mais simples.');
  return { blob, ext: png ? 'png' : 'jpg' };
}
