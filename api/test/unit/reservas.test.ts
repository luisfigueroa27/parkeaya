import { describe, expect, it } from 'vitest';
import { resolveWindow } from '../../src/domain/reservations';
import type { SedeRow } from '../../src/domain/sedes';
import { HttpError } from '../../src/lib/http';
import { DAY, HOUR, limaToUtc } from '../../src/lib/time';

const sede = { modes: 'ambas', allows_overnight: 0, schedule_json: null } as unknown as SedeRow;
const now = limaToUtc(2026, 12, 8, 10, 0);

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as HttpError).code;
  }
  return 'sin_error';
};

describe('ventana de una reserva (RF-040 a RF-044)', () => {
  it('por horas dentro del horario', () => {
    const w = resolveWindow(sede, { mode: 'hora', start: now + HOUR, hours: 2 }, now);
    expect(w).toEqual({ startAt: now + HOUR, endAt: now + 3 * HOUR, units: 2 });
  });

  it('rechaza inicio pasado, más de 7 días y duración inválida', () => {
    expect(code(() => resolveWindow(sede, { mode: 'hora', start: now - HOUR, hours: 1 }, now))).toBe('inicio_pasado');
    expect(code(() => resolveWindow(sede, { mode: 'hora', start: now + 8 * DAY, hours: 1 }, now))).toBe('anticipacion');
    expect(code(() => resolveWindow(sede, { mode: 'hora', start: now + HOUR, hours: 0 }, now))).toBe('duracion');
  });

  it('respeta la modalidad de la sede', () => {
    const soloDia = { ...sede, modes: 'dia' } as SedeRow;
    expect(code(() => resolveWindow(soloDia, { mode: 'hora', start: now + HOUR, hours: 1 }, now))).toBe('modalidad');
  });

  it('por días: un día sin pernocte, varios días solo si la sede lo permite', () => {
    const w = resolveWindow(sede, { mode: 'dia', startDate: '2026-12-09', endDate: '2026-12-09' }, now);
    expect(w.units).toBe(1);
    expect(code(() => resolveWindow(sede, { mode: 'dia', startDate: '2026-12-09', endDate: '2026-12-10' }, now))).toBe('nocturno');
    const pernocta = { ...sede, allows_overnight: 1 } as SedeRow;
    expect(resolveWindow(pernocta, { mode: 'dia', startDate: '2026-12-09', endDate: '2026-12-11' }, now).units).toBe(3);
  });
});
