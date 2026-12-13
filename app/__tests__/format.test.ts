import { dateKey, distance, duration, fromDateKey, hour, initials, priceNumber, soles, statusTone, titleCase } from '../src/lib/format';

describe('formatos para Perú', () => {
  it('muestra soles con dos decimales o compactos', () => {
    expect(soles(250)).toBe('S/ 2.50');
    expect(soles(500, true)).toBe('S/ 5');
    expect(soles(null)).toBe('—');
  });

  it('número de la loseta de precio', () => {
    expect(priceNumber(500)).toBe('5');
    expect(priceNumber(250)).toBe('2.50');
    expect(priceNumber(undefined)).toBe('—');
  });

  it('hora de Lima (UTC−5) y fechas', () => {
    const ms = Date.UTC(2026, 11, 9, 0, 30); // 8 dic 19:30 en Lima
    expect(hour(ms)).toBe('19:30');
    expect(dateKey(ms)).toBe('2026-12-08');
    expect(fromDateKey('2026-12-08', 19, 30)).toBe(ms);
  });

  it('distancias y duraciones legibles', () => {
    expect(distance(0.234)).toBe('230 m');
    expect(distance(1.26)).toBe('1.3 km');
    expect(duration(90 * 60_000)).toBe('1 h 30 min');
    expect(duration(2 * 3600_000)).toBe('2 h');
    expect(duration(15 * 60_000)).toBe('15 min');
  });

  it('nombres y estados', () => {
    expect(initials('ROSA ELENA HUAMÁN')).toBe('RE');
    expect(titleCase('JOSÉ MANUEL')).toBe('José Manuel');
    expect(statusTone('confirmada')).toBe('ok');
    expect(statusTone('expirada')).toBe('bad');
    expect(statusTone('pendiente_pago')).toBe('warn');
  });
});
