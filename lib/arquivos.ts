import { supabase } from '@/lib/supabase';

export const BUCKET_FOTO = 'fotos-recreador';
export const BUCKET_DOC = 'documentos-recreador';

export const urlFoto = (path: string | null | undefined): string | null =>
  path ? supabase.storage.from(BUCKET_FOTO).getPublicUrl(path).data.publicUrl : null;

/** Reduz a foto para no máximo 600 px (JPEG). Também tira a localização/EXIF do celular. */
export async function reduzirFoto(arquivo: File, lado = 600): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Use uma foto JPG, PNG ou WebP.');
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Não foi possível ler a foto.');
  return blob;
}

/** Sobe o arquivo na pasta do usuário com nome aleatório e devolve o caminho. */
export async function subir(bucket: string, userId: string, corpo: Blob, ext: string): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, corpo, { contentType: corpo.type, upsert: false });
  if (error) throw new Error('Não foi possível enviar o arquivo. Tente de novo.');
  return path;
}

export const extDe = (tipo: string) => (tipo === 'application/pdf' ? 'pdf' : tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg');
