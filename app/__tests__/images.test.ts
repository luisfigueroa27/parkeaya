import { img } from '../src/lib/images';

describe('caché de imágenes (ADR-008)', () => {
  it('fotos públicas en memoria y disco', () => {
    const p = img('https://api.parkeaya.online/files/public/sedes/a.webp');
    expect(p.cachePolicy).toBe('memory-disk');
    expect(p.source).toEqual({ uri: 'https://api.parkeaya.online/files/public/sedes/a.webp', cacheKey: 'https://api.parkeaya.online/files/public/sedes/a.webp' });
  });

  it('archivos privados solo en memoria y con clave sin la firma', () => {
    const url = 'https://api.parkeaya.online/files/private/recibos/b.png?exp=1&sig=abc';
    const p = img(url);
    expect(p.cachePolicy).toBe('memory');
    expect(p.source).toEqual({ uri: url, cacheKey: 'https://api.parkeaya.online/files/private/recibos/b.png' });
  });

  it('sin URL no hay imagen', () => {
    expect(img(null).source).toBeUndefined();
  });
});
