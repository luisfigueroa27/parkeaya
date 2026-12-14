import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { call, DEMO, login } from './helpers';

describe('búsqueda y detalle de cocheras (RF-035 a RF-039)', () => {
  it('ordena por distancia y no muestra sedes pendientes', async () => {
    const r = await call('GET', '/sedes?lat=-13.1631&lng=-74.2236&radius=6');
    expect(r.status).toBe(200);
    expect(r.data.count).toBeGreaterThanOrEqual(7);
    const d = r.data.sedes.map((s: { distanceKm: number }) => s.distanceKm);
    expect(d).toEqual([...d].sort((a: number, b: number) => a - b));
    expect(r.data.sedes.some((s: { id: string }) => s.id === 'sede_pendiente')).toBe(false);
    expect((await call('GET', '/sedes/sede_pendiente')).status).toBe(404);
  });

  it('filtra por tipo y precio máximo, ordena por precio', async () => {
    const r = await call('GET', '/sedes?type=vt_camioneta&maxPrice=5.5&sort=precio');
    const p = r.data.sedes.map((s: { priceFromCents: number }) => s.priceFromCents);
    expect(p.every((x: number) => x <= 550)).toBe(true);
    expect(p).toEqual([...p].sort((a: number, b: number) => a - b));
  });

  it('detalle con tarifas y capacidad por tipo', async () => {
    const r = await call('GET', '/sedes/sede_plaza');
    expect(r.status).toBe(200);
    const auto = r.data.sede.tipos.find((t: { vehicleTypeId: string }) => t.vehicleTypeId === 'vt_auto');
    expect(auto.capacity).toBe(21);
  });
});

describe('caché en el borde (ADR-009, criterio 11)', () => {
  it('la segunda búsqueda igual sale de la caché sin consultar D1', async () => {
    const q = '/sedes?lat=-13.16&lng=-74.22&radius=3&type=vt_auto';
    const a = await call('GET', q);
    expect(a.headers.get('x-cache')).toBe('MISS');
    // La vigencia la controla el borde; al teléfono o al navegador se le pide no guardar
    expect(a.headers.get('cache-control')).toBe('no-store');
    expect(a.headers.get('x-cache-ttl')).toBe('15');
    const b = await call('GET', q);
    expect(b.headers.get('x-cache')).toBe('HIT');
    expect(b.headers.get('cache-control')).toBe('no-store');
    expect(b.data).toEqual(a.data);
  });

  it('los datos personales nunca se guardan en cachés intermedias ni del navegador', async () => {
    const driver = await login(...DEMO.conductor);
    const me = await call('GET', '/me', { token: driver.accessToken });
    expect(me.status).toBe(200);
    expect(me.headers.get('cache-control')).toBe('private, no-store');
  });

  it('búsquedas a menos de 50 m comparten la misma entrada', async () => {
    await call('GET', '/sedes?lat=-13.1700&lng=-74.2300');
    const near = await call('GET', '/sedes?lat=-13.17004&lng=-74.23002');
    expect(near.headers.get('x-cache')).toBe('HIT');
  });

  it('el detalle se guarda 30 s para el público, pero el anfitrión lo ve siempre al día', async () => {
    expect((await call('GET', '/sedes/sede_arco')).headers.get('x-cache')).toBe('MISS');
    expect((await call('GET', '/sedes/sede_arco')).headers.get('x-cache')).toBe('HIT');
    const host = await login(...DEMO.anfitrion);
    const own = await call('GET', '/sedes/sede_arco', { token: host.accessToken });
    expect(own.status).toBe(200);
    expect(own.headers.get('x-cache')).toBeNull();
  });

  it('las respuestas de solo lectura devuelven el marcador de réplica de D1 cuando existe', async () => {
    const r = await call('GET', '/vehicle-types');
    expect(r.status).toBe(200);
    const supportsSessions = typeof (env as unknown as { DB: { withSession?: unknown } }).DB.withSession === 'function';
    if (supportsSessions) expect(r.headers.get('x-d1-bookmark')).toBeTruthy();
  });
});

describe('proxy de teselas del mapa (ADR-008)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rechaza teselas fuera de Ayacucho sin llamar al proveedor', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    expect((await call('GET', '/tiles/15/9183/17555.png')).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });

  it('la primera tesela va al proveedor y la segunda sale de la caché', async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    // La respuesta falsa del proveedor se crea dentro de cada solicitud, como haría fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(png, { headers: { 'content-type': 'image/png' } }));
    const a = await call('GET', '/tiles/15/9628/17592.png');
    expect(a.status).toBe(200);
    expect(a.headers.get('x-tile-cache')).toBe('MISS');
    expect(String(spy.mock.calls[0]![0])).toContain('key=llave-de-pruebas');
    const b = await call('GET', '/tiles/15/9628/17592.png');
    expect(b.headers.get('x-tile-cache')).toBe('HIT');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
