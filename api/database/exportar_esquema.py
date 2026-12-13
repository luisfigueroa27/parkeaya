"""Regenera database/esquema.sql aplicando todas las migraciones en SQLite (el motor de D1)."""
import glob, sqlite3

db = sqlite3.connect(":memory:")
for f in sorted(glob.glob("migrations/*.sql")):
    db.executescript(open(f).read())
rows = db.execute(
    "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' "
    "ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, rowid"
).fetchall()
tables = sum(1 for r in rows if r[0] == "table")
indexes = sum(1 for r in rows if r[0] == "index")
head = [
    "-- Esquema completo de la base de datos D1 de ParkeaYa (parkeaya-db).",
    "-- Generado a partir de api/migrations/*.sql. No editar a mano: los cambios van en una migración nueva.",
    f"-- {tables} tablas y {indexes} índices.",
    "",
]
open("database/esquema.sql", "w").write("\n".join(head + [r[2].strip() + ";\n" for r in rows]))
print(f"database/esquema.sql: {tables} tablas, {indexes} índices")
