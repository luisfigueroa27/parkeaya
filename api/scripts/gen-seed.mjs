// Genera seed/demo.sql con usuarios y cocheras de demostración en Huamanga.
// Los nombres de las cocheras son ficticios. NO cargues este archivo en producción real.
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hash = (pw) => {
  const salt = randomBytes(16);
  const h = pbkdf2Sync(pw, salt, 100000, 32, 'sha256');
  return `pbkdf2$100000$${b64url(salt)}$${b64url(h)}`;
};
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const T0 = 1764547200000; // 2025-12-01

const users = [
  ['usr_admin', 'admin', '10000001', 'ADMINISTRADOR', 'PARKEAYA', '', 'admin@demo.parkeaya.pe', '900000001', 'Admin2026', null, null],
  ['usr_anfitrion', 'anfitrion', '10000002', 'ROSA ELENA', 'HUAMÁN', 'QUISPE', 'anfitrion@demo.parkeaya.pe', '900000002', 'Anfitrion2026', null, null],
  ['usr_operador', 'operador', '10000003', 'JOSÉ MANUEL', 'CÁRDENAS', 'ROJAS', 'operador@demo.parkeaya.pe', '900000003', 'Operador2026', 'usr_anfitrion', 'sede_plaza'],
  ['usr_conductor', 'conductor', '10000004', 'LUIS MIGUEL', 'FIGUEROA', 'ARCE', 'conductor@demo.parkeaya.pe', '900000004', 'Conductor2026', null, null],
];

const week = (open, close, sundayClosed = false) => ({
  is24h: false,
  days: Array.from({ length: 7 }, (_, i) => ({ open, close, closed: sundayClosed && i === 0 })),
});
const h24 = { is24h: true, days: Array.from({ length: 7 }, () => ({ open: '00:00', close: '24:00', closed: false })) };

// [id, nombre, dirección, lat, lng, horario, nocturno, modalidades, medios, características, tipos[[tipo, cap, hora, día, retraso]], espacios]
const sedes = [
  ['sede_plaza', 'Cochera Plaza Mayor', 'Jr. 28 de Julio 145, Huamanga', -13.16255, -74.22285, h24, 1, 'ambas', ['efectivo', 'yape', 'plin'], ['techado', 'vigilancia_24h', 'camaras'], [['vt_auto', 18, 500, 3500, 600], ['vt_moto', 10, 250, 1500, 300], ['vt_camioneta', 4, 700, 4500, 800]], ['A-01', 'A-02', 'A-03']],
  ['sede_santaclara', 'Parqueo Santa Clara', 'Jr. Grau 230, Huamanga', -13.16620, -74.22180, week('06:30', '23:00'), 0, 'hora', ['efectivo', 'yape'], ['vigilancia', 'iluminado'], [['vt_auto', 12, 400, 0, 500], ['vt_moto', 8, 200, 0, 250]], []],
  ['sede_mercado', 'Cochera Mercado Andrés Vivanco', 'Jr. 2 de Mayo 410, Huamanga', -13.16010, -74.22520, week('06:00', '21:00'), 0, 'ambas', ['efectivo', 'yape', 'plin'], ['cerca_mercado'], [['vt_auto', 25, 300, 2500, 400], ['vt_moto', 15, 150, 1000, 200], ['vt_camioneta', 6, 500, 3500, 600]], []],
  ['sede_arco', 'Estacionamiento Arco de San Francisco', 'Jr. Lima 120, Huamanga', -13.15890, -74.22310, week('07:00', '22:00', true), 0, 'hora', ['efectivo', 'yape', 'tarjeta'], ['techado', 'camaras'], [['vt_auto', 10, 450, 0, 500]], ['B-01', 'B-02']],
  ['sede_universidad', 'Cochera Ciudad Universitaria', 'Av. Independencia 520, Huamanga', -13.14980, -74.21850, week('06:00', '22:30'), 1, 'ambas', ['efectivo', 'yape'], ['vigilancia_24h', 'amplio'], [['vt_auto', 30, 300, 2000, 400], ['vt_moto', 25, 150, 900, 200]], []],
  ['sede_cusco', 'Parqueo Av. Cusco', 'Av. Cusco 310, Huamanga', -13.17050, -74.21540, h24, 1, 'ambas', ['efectivo', 'yape', 'plin', 'transferencia'], ['vigilancia_24h', 'lavado'], [['vt_auto', 20, 350, 2800, 450], ['vt_camioneta', 8, 550, 4000, 650]], []],
  ['sede_magdalena', 'Cochera La Magdalena', 'Jr. Bellido 655, Huamanga', -13.16890, -74.22870, week('07:00', '21:00', true), 0, 'hora', ['efectivo'], ['economico'], [['vt_auto', 8, 250, 0, 300], ['vt_moto', 6, 120, 0, 150]], []],
  ['sede_terminal', 'Parqueo Terminal Terrestre', 'Av. Javier Pérez de Cuéllar 900, Huamanga', -13.14650, -74.22700, h24, 1, 'ambas', ['efectivo', 'yape', 'tarjeta'], ['vigilancia_24h', 'techado', 'amplio'], [['vt_auto', 40, 400, 3000, 500], ['vt_moto', 20, 200, 1200, 250], ['vt_camioneta', 10, 600, 4200, 700]], []],
];

let sql = `-- Datos de demostración de ParkeaYa (generado por scripts/gen-seed.mjs)\n-- Contraseñas: Admin2026, Anfitrion2026, Operador2026, Conductor2026\n\n`;
for (const [id, role, dni, n, ap, am, email, phone, pw, hostId, sedeId] of users) {
  sql += `INSERT OR IGNORE INTO users (id, role, dni, nombres, apellido_paterno, apellido_materno, birthdate, email, phone, password_hash, dni_verified, host_id, sede_id, active, created_at) VALUES (${[id, role, dni, n, ap, am, '1995-05-10', email, phone, hash(pw), 0, hostId, sedeId, 1, T0].map(q).join(', ')});\n`;
}
sql += '\n';
sedes.forEach(([id, name, address, lat, lng, sched, overnight, modes, methods, features, tipos, spaces], i) => {
  const desc = `Cochera de demostración en el centro de Huamanga. ${features.includes('techado') ? 'Espacios techados. ' : ''}${features.includes('vigilancia_24h') ? 'Vigilancia las 24 horas.' : 'Personal de vigilancia en horario de atención.'}`;
  sql += `INSERT OR IGNORE INTO sedes (id, host_id, name, description, address, district, lat, lng, status, published, schedule_json, allows_overnight, modes, onsite_methods, features, created_at, updated_at, approved_at) VALUES (${[id, 'usr_anfitrion', name, desc, address, 'Ayacucho', lat, lng, 'aprobada', 1, JSON.stringify(sched), overnight, modes, JSON.stringify(methods), JSON.stringify(features), T0 + i, T0 + i, T0 + i].map(q).join(', ')});\n`;
  for (const [vt, cap, ph, pd, late] of tipos) {
    sql += `INSERT OR IGNORE INTO sede_tipos (sede_id, vehicle_type_id, accepted, capacity_general, price_hour_cents, price_day_cents, late_fee_hour_cents) VALUES (${[id, vt, 1, cap, ph, pd || ph * 8, late].map(q).join(', ')});\n`;
  }
  spaces.forEach((label, j) => {
    const sid = `spc_${id}_${j}`;
    sql += `INSERT OR IGNORE INTO spaces (id, sede_id, label, active, created_at) VALUES (${[sid, id, label, 1, T0].map(q).join(', ')});\n`;
    sql += `INSERT OR IGNORE INTO space_types (space_id, vehicle_type_id) VALUES (${q(sid)}, 'vt_auto');\n`;
  });
});

// Una sede pendiente para probar el flujo de aprobación del súper administrador
sql += `INSERT OR IGNORE INTO sedes (id, host_id, name, description, address, district, lat, lng, status, published, schedule_json, allows_overnight, modes, onsite_methods, features, created_at, updated_at) VALUES (${[
  'sede_pendiente', 'usr_anfitrion', 'Cochera Barrio Belén', 'Nueva sede en revisión.', 'Jr. Belén 300, Huamanga', 'Ayacucho', -13.1702, -74.2265, 'pendiente', 1, JSON.stringify(week('07:00', '22:00')), 0, 'hora', '["efectivo"]', '[]', T0 + 100, T0 + 100,
].map(q).join(', ')});\n`;
sql += `INSERT OR IGNORE INTO sede_tipos (sede_id, vehicle_type_id, accepted, capacity_general, price_hour_cents, price_day_cents, late_fee_hour_cents) VALUES ('sede_pendiente', 'vt_auto', 1, 6, 300, 2400, 400);\n\n`;

sql += `INSERT OR IGNORE INTO vehicles (id, user_id, plate, vehicle_type_id, alias, active, created_at) VALUES ('veh_demo_auto', 'usr_conductor', 'ABC-123', 'vt_auto', 'Mi auto', 1, ${T0});\n`;
sql += `INSERT OR IGNORE INTO vehicles (id, user_id, plate, vehicle_type_id, alias, active, created_at) VALUES ('veh_demo_moto', 'usr_conductor', '4521-AY', 'vt_moto', 'Para el trabajo', 1, ${T0});\n`;
sql += `INSERT OR IGNORE INTO payout_methods (host_id, kind, wallet_phone, holder, updated_at) VALUES ('usr_anfitrion', 'billetera', '900000002', 'ROSA ELENA HUAMÁN QUISPE', ${T0});\n`;

mkdirSync(new URL('../seed/', import.meta.url), { recursive: true });
writeFileSync(new URL('../seed/demo.sql', import.meta.url), sql);
console.log('seed/demo.sql generado');
