"""
Evidencia de escalabilidad de la base de datos (criterio 9).

Crea el esquema real de D1 (migrations/*.sql) en SQLite, que es el motor de D1, lo llena con un
volumen de producción simulado y mide las consultas más frecuentes con y sin sus índices.
Muestra el plan de ejecución (EXPLAIN QUERY PLAN) y el tiempo promedio por consulta.

Uso:  python3 database/benchmark_indices.py   (desde la carpeta api)
"""
import glob, random, sqlite3, time

random.seed(7)
SCHEMA = "\n".join(open(f).read() for f in sorted(glob.glob("migrations/*.sql")))
NOW = 1_800_000_000_000
H = 3_600_000
SEDES, HIST, LIVE, DRIVERS = 2_000, 300_000, 2_000, 5_000


def build(drop=()):
    db = sqlite3.connect(":memory:")
    db.executescript(SCHEMA)
    db.execute("PRAGMA foreign_keys=OFF")
    for ix in drop:
        db.execute(f"DROP INDEX {ix}")
    db.execute("INSERT INTO users (id, role, dni, nombres, apellido_paterno, apellido_materno, birthdate, email, phone, password_hash, created_at) VALUES ('h','anfitrion','1','A','B','C','1990-01-01','a@a','900000000','x',0)")
    db.executemany(
        "INSERT INTO sedes (id, host_id, name, address, district, lat, lng, status, published, schedule_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        [(f"s{i}", "h", f"Sede {i}", "x", "Ayacucho", -13.0 - random.random() * 0.6, -74.0 - random.random() * 0.6,
          random.choice(["aprobada"] * 9 + ["pendiente"]), 1, "{}", 0, 0) for i in range(SEDES)],
    )
    rows = []
    for i in range(HIST + LIVE):
        live = i >= HIST
        start = NOW + random.randint(-2, 72) * H if live else NOW - random.randint(1, 900) * 24 * H
        status = random.choice(["confirmada", "pendiente_pago", "en_curso"]) if live else random.choice(["finalizada", "cancelada", "expirada"])
        rows.append((f"r{i}", f"PY-{i}", f"s{random.randrange(SEDES)}", f"d{random.randrange(DRIVERS)}", start, start + 2 * H, status, NOW + 5 * 60_000))
    db.executemany(
        "INSERT INTO reservations (id, code, sede_id, driver_id, vehicle_id, vehicle_type_id, plate, mode, start_at, end_at, amount_cents, commission_cents, host_amount_cents, status, hold_expires_at, created_at, updated_at) "
        "VALUES (?,?,?,?,'v','vt_auto','ABC-123','hora',?,?,1000,100,900,?,?,0,0)",
        rows,
    )
    db.execute("ANALYZE")
    db.commit()
    return db


QUERIES = {
    "Ocupación de una sede (disponibilidad, RF-045)": (
        """SELECT id, start_at, end_at, status FROM reservations
           WHERE sede_id = ? AND start_at < ? AND (end_at > ? OR status = 'en_curso')
             AND (status IN ('confirmada','en_curso','procesando_pago') OR (status = 'pendiente_pago' AND hold_expires_at > ?))""",
        lambda i: (f"s{i % SEDES}", NOW + 3 * H, NOW + H, NOW),
        ["ix_res_sede_time"],
    ),
    "Búsqueda geográfica del inicio (RF-037)": (
        "SELECT id FROM sedes WHERE status = 'aprobada' AND published = 1 AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? LIMIT 300",
        lambda i: (-13.21, -13.11, -74.27, -74.17),
        ["ix_sedes_geo"],
    ),
    "Mis reservas del conductor (RF-051)": (
        "SELECT id FROM reservations WHERE driver_id = ? ORDER BY start_at DESC LIMIT 50",
        lambda i: (f"d{i % DRIVERS}",),
        ["ix_res_driver"],
    ),
    "Retenciones vencidas (Cron, RF-049)": (
        "SELECT DISTINCT sede_id FROM reservations WHERE status = 'pendiente_pago' AND hold_expires_at <= ?",
        lambda i: (NOW,),
        ["ix_res_hold"],
    ),
}


def measure(db, sql, args, n=300):
    plan = " | ".join(r[3] for r in db.execute("EXPLAIN QUERY PLAN " + sql, args(0)))
    t = time.perf_counter()
    for i in range(n):
        db.execute(sql, args(i)).fetchall()
    return plan, (time.perf_counter() - t) / n * 1000


print(f"Datos: {SEDES} sedes, {HIST} reservas históricas y {LIVE} vivas, {DRIVERS} conductores\n")
with_ix = build()
for name, (sql, args, idx) in QUERIES.items():
    without = build(drop=idx)
    p1, t1 = measure(with_ix, sql, args)
    p2, t2 = measure(without, sql, args, n=30)
    print(f"{name}\n  con índice {', '.join(idx)}: {t1:.3f} ms  [{p1}]\n  sin índice: {t2:.3f} ms  [{p2}]\n  mejora: {t2 / t1:.0f}×\n")
