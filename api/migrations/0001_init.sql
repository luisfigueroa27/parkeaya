-- ParkeaYa · Esquema inicial (Cloudflare D1 / SQLite)
-- Fechas en milisegundos epoch (UTC). Importes en céntimos de sol (INTEGER).

PRAGMA foreign_keys = ON;

-- ───────────── Identidad y acceso ─────────────
CREATE TABLE users (
  id                TEXT PRIMARY KEY,
  role              TEXT NOT NULL CHECK (role IN ('conductor','anfitrion','operador','admin')),
  dni               TEXT NOT NULL UNIQUE,
  nombres           TEXT NOT NULL,
  apellido_paterno  TEXT NOT NULL,
  apellido_materno  TEXT NOT NULL DEFAULT '',
  birthdate         TEXT,                       -- YYYY-MM-DD
  email             TEXT NOT NULL UNIQUE,
  phone             TEXT,
  password_hash     TEXT NOT NULL,              -- pbkdf2$iter$salt$hash
  dni_verified      INTEGER NOT NULL DEFAULT 0,
  host_id           TEXT REFERENCES users(id),  -- operador: anfitrión dueño
  sede_id           TEXT,                       -- operador: sede asignada
  active            INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL,
  deleted_at        INTEGER
);
CREATE INDEX ix_users_host ON users(host_id);

CREATE TABLE sessions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  refresh_hash  TEXT NOT NULL UNIQUE,
  expires_at    INTEGER NOT NULL,
  revoked_at    INTEGER,
  created_at    INTEGER NOT NULL,
  user_agent    TEXT
);
CREATE INDEX ix_sessions_user ON sessions(user_id);

-- ───────────── Vehículos ─────────────
CREATE TABLE vehicle_types (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL,
  name        TEXT NOT NULL,
  icon        TEXT NOT NULL DEFAULT 'car',
  host_id     TEXT REFERENCES users(id),   -- NULL = tipo predefinido de la plataforma
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_vehicle_types_code ON vehicle_types(IFNULL(host_id,''), code);

CREATE TABLE vehicles (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id),
  plate            TEXT NOT NULL,
  vehicle_type_id  TEXT NOT NULL REFERENCES vehicle_types(id),
  alias            TEXT,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_vehicles_user_plate ON vehicles(user_id, plate);

-- ───────────── Sedes (cocheras) ─────────────
CREATE TABLE sedes (
  id                TEXT PRIMARY KEY,
  host_id           TEXT NOT NULL REFERENCES users(id),
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  address           TEXT NOT NULL,
  district          TEXT NOT NULL DEFAULT '',
  lat               REAL NOT NULL,
  lng               REAL NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobada','rechazada')),
  rejection_reason  TEXT,
  published         INTEGER NOT NULL DEFAULT 1,
  schedule_json     TEXT NOT NULL,           -- {"is24h":false,"days":[{"open":"07:00","close":"22:00","closed":false} x7]}
  allows_overnight  INTEGER NOT NULL DEFAULT 0,
  modes             TEXT NOT NULL DEFAULT 'ambas' CHECK (modes IN ('hora','dia','ambas')),
  onsite_methods    TEXT NOT NULL DEFAULT '["efectivo","yape"]',
  features          TEXT NOT NULL DEFAULT '[]',  -- ["techado","vigilancia_24h","camaras",...]
  cover_key         TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  approved_at       INTEGER
);
CREATE INDEX ix_sedes_geo ON sedes(status, published, lat, lng);
CREATE INDEX ix_sedes_host ON sedes(host_id);

CREATE TABLE sede_files (
  id          TEXT PRIMARY KEY,
  sede_id     TEXT NOT NULL REFERENCES sedes(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('foto','recibo')),
  r2_key      TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX ix_sede_files ON sede_files(sede_id, kind, position);

-- Tipos aceptados por sede: tarifa, capacidad general (sin identificador) y tarifa por retraso
CREATE TABLE sede_tipos (
  sede_id             TEXT NOT NULL REFERENCES sedes(id) ON DELETE CASCADE,
  vehicle_type_id     TEXT NOT NULL REFERENCES vehicle_types(id),
  accepted            INTEGER NOT NULL DEFAULT 1,
  capacity_general    INTEGER NOT NULL DEFAULT 0,
  price_hour_cents    INTEGER NOT NULL,
  price_day_cents     INTEGER NOT NULL,
  late_fee_hour_cents INTEGER NOT NULL,
  PRIMARY KEY (sede_id, vehicle_type_id)
);

-- Espacios individuales con identificador
CREATE TABLE spaces (
  id          TEXT PRIMARY KEY,
  sede_id     TEXT NOT NULL REFERENCES sedes(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_spaces_label ON spaces(sede_id, label);

CREATE TABLE space_types (
  space_id         TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  vehicle_type_id  TEXT NOT NULL REFERENCES vehicle_types(id),
  PRIMARY KEY (space_id, vehicle_type_id)
);

-- ───────────── Reservas ─────────────
CREATE TABLE reservations (
  id                  TEXT PRIMARY KEY,
  code                TEXT NOT NULL UNIQUE,
  driver_id           TEXT NOT NULL REFERENCES users(id),
  sede_id             TEXT NOT NULL REFERENCES sedes(id),
  vehicle_id          TEXT NOT NULL REFERENCES vehicles(id),
  vehicle_type_id     TEXT NOT NULL REFERENCES vehicle_types(id),
  plate               TEXT NOT NULL,
  space_id            TEXT REFERENCES spaces(id),
  mode                TEXT NOT NULL CHECK (mode IN ('hora','dia')),
  start_at            INTEGER NOT NULL,
  end_at              INTEGER NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('pendiente_pago','procesando_pago','confirmada','en_curso','finalizada','cancelada','expirada')),
  hold_expires_at     INTEGER,
  processing_at       INTEGER,
  amount_cents        INTEGER NOT NULL,
  commission_cents    INTEGER NOT NULL,
  host_amount_cents   INTEGER NOT NULL,
  refund_cents        INTEGER NOT NULL DEFAULT 0,
  cancelled_at        INTEGER,
  cancel_policy       TEXT,
  notified_start      INTEGER NOT NULL DEFAULT 0,
  notified_extend     INTEGER NOT NULL DEFAULT 0,
  notified_end        INTEGER NOT NULL DEFAULT 0,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX ix_res_sede_time ON reservations(sede_id, status, start_at, end_at);
CREATE INDEX ix_res_driver ON reservations(driver_id, start_at);
CREATE INDEX ix_res_hold ON reservations(status, hold_expires_at);

CREATE TABLE reservation_extensions (
  id                TEXT PRIMARY KEY,
  reservation_id    TEXT NOT NULL REFERENCES reservations(id),
  hours             INTEGER NOT NULL,
  old_end_at        INTEGER NOT NULL,
  new_end_at        INTEGER NOT NULL,
  amount_cents      INTEGER NOT NULL,
  commission_cents  INTEGER NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('pendiente_pago','procesando_pago','pagada','expirada')),
  hold_expires_at   INTEGER NOT NULL,
  created_at        INTEGER NOT NULL
);
CREATE INDEX ix_ext_res ON reservation_extensions(reservation_id, status);

-- ───────────── Pagos ─────────────
CREATE TABLE payments (
  id                  TEXT PRIMARY KEY,
  reservation_id      TEXT NOT NULL REFERENCES reservations(id),
  extension_id        TEXT REFERENCES reservation_extensions(id),
  provider            TEXT NOT NULL CHECK (provider IN ('culqi','demo')),
  provider_charge_id  TEXT,
  amount_cents        INTEGER NOT NULL,
  refunded_cents      INTEGER NOT NULL DEFAULT 0,
  currency            TEXT NOT NULL DEFAULT 'PEN',
  status              TEXT NOT NULL CHECK (status IN ('exitoso','fallido','reembolsado','reembolso_parcial')),
  email               TEXT,
  error_message       TEXT,
  created_at          INTEGER NOT NULL
);
CREATE UNIQUE INDEX ux_payments_charge ON payments(provider_charge_id) WHERE provider_charge_id IS NOT NULL;
-- Idempotencia: a lo sumo un pago exitoso por reserva/ampliación
CREATE UNIQUE INDEX ux_payments_ok ON payments(reservation_id, IFNULL(extension_id,'')) WHERE status <> 'fallido';

CREATE TABLE refunds (
  id                  TEXT PRIMARY KEY,
  payment_id          TEXT NOT NULL REFERENCES payments(id),
  provider_refund_id  TEXT,
  amount_cents        INTEGER NOT NULL,
  status              TEXT NOT NULL,
  created_at          INTEGER NOT NULL
);

CREATE TABLE webhook_events (
  id            TEXT PRIMARY KEY,   -- id del evento del proveedor
  provider      TEXT NOT NULL,
  type          TEXT NOT NULL,
  payload       TEXT NOT NULL,
  received_at   INTEGER NOT NULL,
  processed_at  INTEGER,
  result        TEXT
);

-- ───────────── Entradas y salidas ─────────────
CREATE TABLE entries (
  id                TEXT PRIMARY KEY,
  ticket_code       TEXT NOT NULL UNIQUE,
  sede_id           TEXT NOT NULL REFERENCES sedes(id),
  reservation_id    TEXT REFERENCES reservations(id),
  plate             TEXT NOT NULL,
  vehicle_type_id   TEXT NOT NULL REFERENCES vehicle_types(id),
  space_id          TEXT REFERENCES spaces(id),
  phone             TEXT,
  entered_at        INTEGER NOT NULL,
  exited_at         INTEGER,
  status            TEXT NOT NULL CHECK (status IN ('abierta','cerrada')),
  rate_hour_cents   INTEGER NOT NULL,
  amount_cents      INTEGER NOT NULL DEFAULT 0,   -- cobro presencial (sin reserva o por retraso)
  payment_method    TEXT,
  operator_in_id    TEXT REFERENCES users(id),
  operator_out_id   TEXT REFERENCES users(id)
);
CREATE INDEX ix_entries_sede ON entries(sede_id, status, entered_at);
CREATE INDEX ix_entries_plate ON entries(sede_id, plate);
-- Una reserva solo puede tener una entrada
CREATE UNIQUE INDEX ux_entries_reservation ON entries(reservation_id) WHERE reservation_id IS NOT NULL;

-- ───────────── Finanzas ─────────────
CREATE TABLE ledger_entries (
  id              TEXT PRIMARY KEY,
  beneficiary     TEXT NOT NULL CHECK (beneficiary IN ('plataforma','anfitrion','conductor')),
  host_id         TEXT REFERENCES users(id),
  sede_id         TEXT REFERENCES sedes(id),
  reservation_id  TEXT REFERENCES reservations(id),
  withdrawal_id   TEXT,
  kind            TEXT NOT NULL,
  amount_cents    INTEGER NOT NULL,
  available_at    INTEGER NOT NULL,
  note            TEXT,
  created_at      INTEGER NOT NULL
);
CREATE INDEX ix_ledger_host ON ledger_entries(host_id, available_at);
CREATE INDEX ix_ledger_res ON ledger_entries(reservation_id);

CREATE TABLE payout_methods (
  host_id         TEXT PRIMARY KEY REFERENCES users(id),
  kind            TEXT NOT NULL CHECK (kind IN ('banco','billetera')),
  bank            TEXT,
  account_number  TEXT,
  cci             TEXT,
  wallet_phone    TEXT,
  holder          TEXT NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE withdrawals (
  id            TEXT PRIMARY KEY,
  host_id       TEXT NOT NULL REFERENCES users(id),
  amount_cents  INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('solicitada','aprobada','rechazada','pagada')),
  reason        TEXT,
  receipt_key   TEXT,
  payout_snapshot TEXT,
  requested_at  INTEGER NOT NULL,
  decided_at    INTEGER,
  paid_at       INTEGER,
  decided_by    TEXT REFERENCES users(id)
);
CREATE INDEX ix_withdrawals_host ON withdrawals(host_id, requested_at);

-- ───────────── Notificaciones y auditoría ─────────────
CREATE TABLE notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  data_json   TEXT,
  read_at     INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX ix_notifications_user ON notifications(user_id, created_at);

-- Estado del aviso de capacidad (80 %) para no repetirlo hasta que baje del umbral
CREATE TABLE capacity_alerts (
  sede_id          TEXT NOT NULL,
  vehicle_type_id  TEXT NOT NULL,
  above            INTEGER NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (sede_id, vehicle_type_id)
);

CREATE TABLE audit_log (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  data_json   TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX ix_audit_created ON audit_log(created_at);

-- Tipos de vehículo predefinidos (RF-024)
INSERT INTO vehicle_types (id, code, name, icon, host_id, active, created_at) VALUES
  ('vt_auto', 'auto', 'Auto', 'car', NULL, 1, 0),
  ('vt_moto', 'moto', 'Moto', 'bicycle', NULL, 1, 0),
  ('vt_camioneta', 'camioneta', 'Camioneta', 'bus', NULL, 1, 0);
