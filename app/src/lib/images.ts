import type { ImageProps } from 'expo-image';

/**
 * Props de caché para expo-image.
 * - Fotos públicas (R2 vía /files/public/...): memoria y disco; no se vuelven a descargar.
 * - Archivos privados (comprobantes, documentos): solo memoria, para no dejarlos guardados en el
 *   teléfono. Sus URL firmadas cambian cada 10 minutos; la clave de caché usa la ruta sin la firma.
 */
export function img(url?: string | null): Pick<ImageProps, 'source' | 'cachePolicy' | 'recyclingKey'> {
  if (!url) return { source: undefined };
  const key = url.split('?')[0];
  const isPrivate = key.includes('/files/private/');
  return {
    source: { uri: url, cacheKey: key },
    cachePolicy: isPrivate ? 'memory' : 'memory-disk',
    recyclingKey: key,
  };
}
