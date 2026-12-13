import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE, dayWindow, isOpenAt, parseSchedule, validateHourWindow, type Schedule } from '../../src/domain/schedule';
import { formatLima, hhmmToMinutes, HOUR, limaDateString, limaDateToUtc, limaParts, limaToUtc } from '../../src/lib/time';

describe('hora de Lima (UTC−5)', () => {
  it('convierte ida y vuelta', () => {
    const ms = limaToUtc(2026, 12, 8, 19, 30);
    expect(new Date(ms).toISOString()).toBe('2026-12-09T00:30:00.000Z');
    expect(limaParts(ms)).toMatchObject({ y: 2026, m: 12, d: 8, hh: 19, mm: 30, dow: 2 });
    expect(limaDateString(ms)).toBe('2026-12-08');
  });
  it('valida fechas y formatea', () => {
    expect(() => limaDateToUtc('2026-13')).toThrow();
    expect(hhmmToMinutes('24:00')).toBe(1440);
    expect(formatLima(limaToUtc(2026, 12, 8, 9, 5))).toBe('martes 8 dic, 09:05');
  });
});

describe('horario de atención (RF-018, RF-042, RF-043)', () => {
  const s: Schedule = DEFAULT_SCHEDULE; // 07:00 a 22:00 todos los días
  const at = (h: number, m = 0) => limaToUtc(2026, 12, 8, h, m);

  it('abre a las 07:00 y cierra a las 22:00', () => {
    expect(isOpenAt(s, at(6, 59))).toBe(false);
    expect(isOpenAt(s, at(7))).toBe(true);
    expect(isOpenAt(s, at(22))).toBe(false);
    expect(isOpenAt(s, at(22), true)).toBe(true); // se puede salir justo al cierre
  });

  it('rechaza reservas fuera del horario o que cruzan la noche', () => {
    expect(validateHourWindow(s, at(20), at(22), false)).toBeNull();
    expect(validateHourWindow(s, at(5), at(8), false)).toMatch(/hora de inicio/);
    expect(validateHourWindow(s, at(21), at(23), true)).toMatch(/hora de salida/);
  });

  it('sede 24 horas siempre atiende', () => {
    const h24: Schedule = { is24h: true, days: DEFAULT_SCHEDULE.days };
    expect(isOpenAt(h24, at(3))).toBe(true);
    expect(dayWindow(h24, '2026-12-08')).toEqual({ start: limaDateToUtc('2026-12-08'), end: limaDateToUtc('2026-12-08') + 24 * HOUR });
  });

  it('día cerrado no tiene ventana', () => {
    const days = DEFAULT_SCHEDULE.days.map((d, i) => (i === 0 ? { ...d, closed: true } : d));
    expect(dayWindow({ is24h: false, days }, '2026-12-13')).toBeNull(); // domingo
  });

  it('un horario dañado usa el horario por defecto', () => {
    expect(parseSchedule('{no es json')).toBe(DEFAULT_SCHEDULE);
    expect(parseSchedule(null)).toBe(DEFAULT_SCHEDULE);
  });
});
