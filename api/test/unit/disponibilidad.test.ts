import { describe, expect, it } from 'vitest';
import { maxOverlap } from '../../src/domain/availability';

describe('barrido de intervalos para la disponibilidad (RF-045, RF-046)', () => {
  it('sin ocupaciones el máximo es 0', () => {
    expect(maxOverlap([], 0, 100)).toBe(0);
  });

  it('cuenta superposiciones simultáneas', () => {
    const iv = [{ s: 0, e: 10 }, { s: 5, e: 15 }, { s: 8, e: 12 }];
    expect(maxOverlap(iv, 0, 20)).toBe(3);
  });

  it('una salida y una entrada en el mismo instante no se superponen', () => {
    expect(maxOverlap([{ s: 0, e: 10 }, { s: 10, e: 20 }], 0, 20)).toBe(1);
  });

  it('solo cuenta lo que cae dentro de la ventana consultada', () => {
    const iv = [{ s: 0, e: 10 }, { s: 30, e: 40 }, { s: 35, e: 50 }];
    expect(maxOverlap(iv, 0, 20)).toBe(1);
    expect(maxOverlap(iv, 20, 60)).toBe(2);
    expect(maxOverlap(iv, 10, 30)).toBe(0);
  });

  it('escala a muchas reservas', () => {
    const iv = Array.from({ length: 5000 }, (_, i) => ({ s: i, e: i + 100 }));
    expect(maxOverlap(iv, 0, 10_000)).toBe(100);
  });
});
