import { describe, expect, it } from 'vitest';
import { maxOverlap, summarizeAvailability, toOccupations, type SpaceRow } from '../../src/domain/availability';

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

describe('cálculo de disponibilidad sobre datos ya leídos (una sola ida y vuelta a D1)', () => {
  const HORA = 3_600_000;
  const espacios: SpaceRow[] = [
    { id: 'e1', label: 'A-01', vehicle_type_id: 'auto' },
    { id: 'e2', label: 'A-02', vehicle_type_id: 'auto' },
    { id: 'm1', label: 'M-01', vehicle_type_id: 'moto' },
  ];

  it('descuenta reservas en zona general y espacios numerados ocupados', () => {
    const occ = toOccupations(
      [
        [
          { id: 'r1', vehicle_type_id: 'auto', space_id: null, start_at: 0, end_at: HORA, status: 'confirmada' },
          { id: 'r2', vehicle_type_id: 'auto', space_id: 'e1', start_at: 0, end_at: HORA, status: 'confirmada' },
        ],
        [],
        [],
      ],
      0,
    );
    const a = summarizeAvailability({ capacity_general: 3, accepted: 1 }, espacios, occ, 'auto', 0, HORA);
    expect(a).toMatchObject({ capacityGeneral: 3, pooledFree: 2, totalSpaces: 2, available: 3 });
    expect(a.freeSpaces).toEqual([{ id: 'e2', label: 'A-02' }]);
  });

  it('un tipo no aceptado por la sede no tiene cupos', () => {
    expect(summarizeAvailability({ capacity_general: 5, accepted: 0 }, espacios, [], 'auto', 0, HORA).available).toBe(0);
    expect(summarizeAvailability(undefined, espacios, [], 'auto', 0, HORA).available).toBe(0);
  });

  it('ignora la reserva que se está modificando (ampliaciones)', () => {
    const occ = toOccupations(
      [[{ id: 'r1', vehicle_type_id: 'moto', space_id: null, start_at: 0, end_at: HORA, status: 'confirmada' }], [], []],
      0,
      'r1',
    );
    expect(summarizeAvailability({ capacity_general: 1, accepted: 1 }, espacios, occ, 'moto', 0, HORA).pooledFree).toBe(1);
  });
});
