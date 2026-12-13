import { describe, expect, it } from 'vitest';
import { zDni, zEmail, zHHMM, zPassword, zPhone, zPlate } from '../../src/lib/validate';
import { boundingBox, haversineKm, HUAMANGA } from '../../src/lib/geo';
import { tileAllowed } from '../../src/routes/tiles';
import { cacheKey } from '../../src/lib/cache';

describe('validaciones de entrada (RF-001, RF-012)', () => {
  it('DNI de 8 dígitos y celular peruano', () => {
    expect(zDni.safeParse('12345678').success).toBe(true);
    expect(zDni.safeParse('1234567').success).toBe(false);
    expect(zPhone.safeParse('987654321').success).toBe(true);
    expect(zPhone.safeParse('887654321').success).toBe(false);
  });
  it('normaliza placa y correo', () => {
    expect(zPlate.parse(' abc-123 ')).toBe('ABC-123');
    expect(zPlate.safeParse('A1').success).toBe(false);
    expect(zEmail.parse('  Luis@Correo.PE ')).toBe('luis@correo.pe');
  });
  it('contraseña con letras y números, horas HH:MM', () => {
    expect(zPassword.safeParse('Clave2026').success).toBe(true);
    expect(zPassword.safeParse('soloLetras').success).toBe(false);
    expect(zHHMM.safeParse('24:00').success).toBe(true);
    expect(zHHMM.safeParse('25:00').success).toBe(false);
  });
});

describe('búsqueda geográfica (RF-037)', () => {
  it('haversine: Plaza de Armas a un punto a ~1.1 km', () => {
    const d = haversineKm(HUAMANGA.lat, HUAMANGA.lng, HUAMANGA.lat + 0.01, HUAMANGA.lng);
    expect(d).toBeGreaterThan(1.1);
    expect(d).toBeLessThan(1.12);
  });
  it('la caja contiene el círculo de búsqueda', () => {
    const b = boundingBox(HUAMANGA.lat, HUAMANGA.lng, 2);
    expect(haversineKm(HUAMANGA.lat, HUAMANGA.lng, b.maxLat, HUAMANGA.lng)).toBeCloseTo(2, 1);
    expect(haversineKm(HUAMANGA.lat, HUAMANGA.lng, HUAMANGA.lat, b.maxLng)).toBeCloseTo(2, 1);
  });
});

describe('teselas del mapa solo para Ayacucho (ADR-008)', () => {
  const tile = (lat: number, lng: number, z: number) => {
    const x = Math.floor(((lng + 180) / 360) * 2 ** z);
    const r = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
    return [z, x, y] as const;
  };
  it('acepta Huamanga y rechaza Lima en zoom alto', () => {
    expect(tileAllowed(...tile(-13.1588, -74.2232, 15))).toBe(true);
    expect(tileAllowed(...tile(-12.05, -77.04, 15))).toBe(false);
    expect(tileAllowed(...tile(-12.05, -77.04, 5))).toBe(true);
    expect(tileAllowed(20, 0, 0)).toBe(false);
  });
});

describe('claves de caché estables (ADR-009)', () => {
  it('ignora el orden y los valores vacíos', () => {
    expect(cacheKey('sedes', { lng: -74.2, lat: -13.1, q: undefined, type: '' })).toBe('sedes?lat=-13.1&lng=-74.2');
    expect(cacheKey('sedes', {})).toBe('sedes');
  });
});
