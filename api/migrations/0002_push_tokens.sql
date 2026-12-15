-- Notificaciones push (especificación 004): dispositivos de cada usuario y tickets de Expo por revisar.

-- Un token de Expo identifica una instalación de la app en un celular. Si otra persona inicia
-- sesión en el mismo celular, el token pasa a su cuenta (ON CONFLICT en el registro).
CREATE TABLE push_tokens (
  token         TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  platform      TEXT NOT NULL CHECK (platform IN ('android','ios')),
  device_name   TEXT,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  disabled_at   INTEGER
);
CREATE INDEX ix_push_tokens_user ON push_tokens(user_id, disabled_at);

-- Tickets que devuelve Expo al aceptar un envío. A los 15 minutos se consulta su recibo para
-- saber si el celular desinstaló la app (DeviceNotRegistered) y dejar de enviarle.
CREATE TABLE push_tickets (
  id          TEXT PRIMARY KEY,
  token       TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX ix_push_tickets_created ON push_tickets(created_at);
