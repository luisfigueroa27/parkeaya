import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { requireAuth } from '../lib/auth';
import { all, audit, first, now, parseJson, run, stmt, uid } from '../lib/db';
import { publicFileUrl, signedFileUrl, storeImage } from '../lib/files';
import { badRequest, conflict, notFound } from '../lib/http';
import { formatSoles } from '../lib/money';
import { body, query } from '../lib/validate';
import { notifyUser } from '../domain/notify';
import { loadSedeDetail } from './public';
import type { SedeRow } from '../domain/sedes';
import { reindexFaq } from '../domain/assistant';

export const admin = new Hono<AppEnv>();
admin.use('*', requireAuth('admin'));

admin.get('/summary', async (c) => {
  const t = now();
  const s = await first<Record<string, number>>(
    c.env.DB,
    `SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'conductor' AND deleted_at IS NULL) AS conductores,
      (SELECT COUNT(*) FROM users WHERE role = 'anfitrion' AND deleted_at IS NULL) AS anfitriones,
      (SELECT COUNT(*) FROM users WHERE role = 'operador' AND deleted_at IS NULL) AS operadores,
      (SELECT COUNT(*) FROM sedes WHERE status = 'aprobada') AS sedes_aprobadas,
      (SELECT COUNT(*) FROM sedes WHERE status = 'pendiente') AS sedes_pendientes,
      (SELECT COUNT(*) FROM reservations WHERE status IN ('confirmada','en_curso')) AS reservas_activas,
      (SELECT COUNT(*) FROM reservations WHERE status = 'finalizada') AS reservas_finalizadas,
      (SELECT COUNT(*) FROM reservations WHERE status = 'cancelada') AS reservas_canceladas,
      (SELECT COALESCE(SUM(amount_cents),0) FROM payments WHERE status <> 'fallido') AS cobrado,
      (SELECT COALESCE(SUM(amount_cents),0) FROM ledger_entries WHERE beneficiary = 'plataforma') AS ingreso_plataforma,
      (SELECT COALESCE(SUM(amount_cents),0) FROM ledger_entries WHERE kind = 'devolucion') AS devoluciones,
      (SELECT COUNT(*) FROM withdrawals WHERE status IN ('solicitada','aprobada')) AS liquidaciones_pendientes`,
  );
  return c.json({ summary: s, generatedAt: t });
});

// ───────────── Aprobación de sedes (RF-031, RF-032) ─────────────

admin.get('/sedes', async (c) => {
  const p = query(c, z.object({ status: z.enum(['pendiente', 'aprobada', 'rechazada']).default('pendiente') }));
  const rows = await all<SedeRow & { host_nombres: string; host_ap: string; host_phone: string | null; host_email: string }>(
    c.env.DB,
    `SELECT s.*, u.nombres AS host_nombres, u.apellido_paterno AS host_ap, u.phone AS host_phone, u.email AS host_email
     FROM sedes s JOIN users u ON u.id = s.host_id WHERE s.status = ? ORDER BY s.updated_at DESC LIMIT 100`,
    p.status,
  );
  return c.json({
    sedes: rows.map((s) => ({
      id: s.id,
      name: s.name,
      address: s.address,
      status: s.status,
      rejectionReason: s.rejection_reason,
      coverUrl: publicFileUrl(c.env, s.cover_key),
      host: { name: `${s.host_nombres} ${s.host_ap}`, phone: s.host_phone, email: s.host_email },
      updatedAt: s.updated_at,
    })),
  });
});

admin.get('/sedes/:id', async (c) => {
  const s = await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', c.req.param('id'));
  if (!s) throw notFound();
  const receipts = await all<{ id: string; r2_key: string }>(c.env.DB, "SELECT id, r2_key FROM sede_files WHERE sede_id = ? AND kind = 'recibo'", s.id);
  const host = await first<{ nombres: string; apellido_paterno: string; apellido_materno: string; dni: string; phone: string | null; email: string; dni_verified: number }>(
    c.env.DB,
    'SELECT nombres, apellido_paterno, apellido_materno, dni, phone, email, dni_verified FROM users WHERE id = ?',
    s.host_id,
  );
  return c.json({
    sede: await loadSedeDetail(c, s),
    rejectionReason: s.rejection_reason,
    receipts: await Promise.all(receipts.map(async (r) => ({ id: r.id, url: await signedFileUrl(c.env, r.r2_key) }))),
    host: host ? { ...host, dniVerified: Boolean(host.dni_verified) } : null,
  });
});

admin.post('/sedes/:id/approve', async (c) => {
  const s = await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', c.req.param('id'));
  if (!s) throw notFound();
  if (s.status === 'aprobada') throw conflict('La sede ya está aprobada.');
  const photos = await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM sede_files WHERE sede_id = ? AND kind = 'foto'", s.id);
  if (!photos?.n) throw badRequest('La sede no tiene fotos; pide al anfitrión que las suba.');
  const t = now();
  await run(c.env.DB, "UPDATE sedes SET status = 'aprobada', rejection_reason = NULL, approved_at = ?, updated_at = ? WHERE id = ?", t, t, s.id);
  await notifyUser(c.env, s.host_id, 'sede_aprobada', '¡Tu sede fue aprobada!', `${s.name} ya aparece en las búsquedas.`, { sedeId: s.id });
  await audit(c.env, c.var.user.id, 'sede_aprobada', 'sede', s.id); // RF-100
  return c.json({ ok: true });
});

admin.post('/sedes/:id/reject', async (c) => {
  const b = await body(c, z.object({ reason: z.string().trim().min(5).max(400) }));
  const s = await first<SedeRow>(c.env.DB, 'SELECT * FROM sedes WHERE id = ?', c.req.param('id'));
  if (!s) throw notFound();
  if (s.status !== 'pendiente') throw conflict('Solo se pueden rechazar sedes pendientes.');
  await run(c.env.DB, "UPDATE sedes SET status = 'rechazada', rejection_reason = ?, updated_at = ? WHERE id = ?", b.reason, now(), s.id);
  await notifyUser(c.env, s.host_id, 'sede_rechazada', 'Tu sede necesita cambios', b.reason, { sedeId: s.id });
  await audit(c.env, c.var.user.id, 'sede_rechazada', 'sede', s.id, { reason: b.reason });
  return c.json({ ok: true });
});

// ───────────── Liquidaciones (RF-086 a RF-089) ─────────────

admin.get('/withdrawals', async (c) => {
  const p = query(c, z.object({ status: z.enum(['solicitada', 'aprobada', 'rechazada', 'pagada']).optional() }));
  const rows = await all<{ id: string; host_id: string; amount_cents: number; status: string; reason: string | null; receipt_key: string | null; payout_snapshot: string | null; requested_at: number; paid_at: number | null; nombres: string; apellido_paterno: string; phone: string | null }>(
    c.env.DB,
    `SELECT w.*, u.nombres, u.apellido_paterno, u.phone FROM withdrawals w JOIN users u ON u.id = w.host_id
     ${p.status ? 'WHERE w.status = ?' : ''} ORDER BY w.requested_at DESC LIMIT 100`,
    ...(p.status ? [p.status] : []),
  );
  return c.json({
    withdrawals: await Promise.all(
      rows.map(async (w) => ({
        id: w.id,
        amountCents: w.amount_cents,
        status: w.status,
        reason: w.reason,
        requestedAt: w.requested_at,
        paidAt: w.paid_at,
        host: { id: w.host_id, name: `${w.nombres} ${w.apellido_paterno}`, phone: w.phone },
        payout: parseJson<Record<string, unknown> | null>(w.payout_snapshot, null),
        receiptUrl: w.receipt_key ? await signedFileUrl(c.env, w.receipt_key) : null,
      })),
    ),
  });
});

async function loadWithdrawal(db: D1Database, id: string) {
  const w = await first<{ id: string; host_id: string; amount_cents: number; status: string }>(db, 'SELECT id, host_id, amount_cents, status FROM withdrawals WHERE id = ?', id);
  if (!w) throw notFound('Solicitud no encontrada.');
  return w;
}

admin.post('/withdrawals/:id/approve', async (c) => {
  const w = await loadWithdrawal(c.env.DB, c.req.param('id'));
  if (w.status !== 'solicitada') throw conflict('La solicitud ya fue revisada.');
  await run(c.env.DB, "UPDATE withdrawals SET status = 'aprobada', decided_at = ?, decided_by = ? WHERE id = ? AND status = 'solicitada'", now(), c.var.user.id, w.id);
  await notifyUser(c.env, w.host_id, 'liquidacion_aprobada', 'Liquidación aprobada', `${formatSoles(w.amount_cents)} · te avisaremos cuando se transfiera.`, { withdrawalId: w.id });
  await audit(c.env, c.var.user.id, 'liquidacion_aprobada', 'withdrawal', w.id);
  return c.json({ ok: true });
});

admin.post('/withdrawals/:id/reject', async (c) => {
  const b = await body(c, z.object({ reason: z.string().trim().min(5).max(300) }));
  const w = await loadWithdrawal(c.env.DB, c.req.param('id'));
  if (!['solicitada', 'aprobada'].includes(w.status)) throw conflict('La solicitud ya fue cerrada.');
  const t = now();
  const res = await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE withdrawals SET status = 'rechazada', reason = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status IN ('solicitada','aprobada')", b.reason, t, c.var.user.id, w.id),
    // Se devuelve el importe al saldo del anfitrión
    stmt(
      c.env.DB,
      `INSERT INTO ledger_entries (id, beneficiary, host_id, withdrawal_id, kind, amount_cents, available_at, created_at)
       SELECT ?, 'anfitrion', ?, ?, 'retiro_revertido', ?, ?, ? WHERE (SELECT status FROM withdrawals WHERE id = ?) = 'rechazada'
         AND NOT EXISTS (SELECT 1 FROM ledger_entries WHERE withdrawal_id = ? AND kind = 'retiro_revertido')`,
      uid('led'),
      w.host_id,
      w.id,
      w.amount_cents,
      t,
      t,
      w.id,
      w.id,
    ),
  ]);
  if (!res[0]?.meta.changes) throw conflict('La solicitud ya fue cerrada.');
  await notifyUser(c.env, w.host_id, 'liquidacion_rechazada', 'Liquidación rechazada', b.reason, { withdrawalId: w.id });
  await audit(c.env, c.var.user.id, 'liquidacion_rechazada', 'withdrawal', w.id, { reason: b.reason });
  return c.json({ ok: true });
});

// Registrar la transferencia realizada con su comprobante (imagen en R2, privada)
admin.post('/withdrawals/:id/pay', async (c) => {
  const w = await loadWithdrawal(c.env.DB, c.req.param('id'));
  if (w.status !== 'aprobada') throw conflict('Primero aprueba la solicitud.');
  let receiptKey: string | null = null;
  const ct = c.req.header('content-type') ?? '';
  if (ct.includes('multipart/form-data')) {
    const stored = await storeImage(c.env, await c.req.formData(), `private/liquidaciones/${w.id}`);
    receiptKey = stored.key;
  }
  const t = now();
  const n = await run(c.env.DB, "UPDATE withdrawals SET status = 'pagada', paid_at = ?, receipt_key = ? WHERE id = ? AND status = 'aprobada'", t, receiptKey, w.id);
  if (!n) throw conflict('La solicitud cambió de estado.');
  await notifyUser(c.env, w.host_id, 'liquidacion_pagada', 'Liquidación completada', `Transferimos ${formatSoles(w.amount_cents)} a tu método de cobro.`, { withdrawalId: w.id });
  await audit(c.env, c.var.user.id, 'liquidacion_pagada', 'withdrawal', w.id);
  return c.json({ ok: true });
});

// ───────────── Usuarios y auditoría (RF-099, RF-100) ─────────────

admin.get('/users', async (c) => {
  const p = query(c, z.object({ role: z.enum(['conductor', 'anfitrion', 'operador', 'admin']).optional(), q: z.string().trim().max(40).optional() }));
  const args: unknown[] = [];
  let sql = 'SELECT id, role, dni, nombres, apellido_paterno AS apellidoPaterno, email, phone, active, created_at AS createdAt FROM users WHERE deleted_at IS NULL';
  if (p.role) {
    sql += ' AND role = ?';
    args.push(p.role);
  }
  if (p.q) {
    sql += ' AND (dni LIKE ? OR email LIKE ? OR nombres LIKE ? OR apellido_paterno LIKE ?)';
    const like = `%${p.q}%`;
    args.push(like, like, like, like);
  }
  const rows = await all(c.env.DB, sql + ' ORDER BY created_at DESC LIMIT 100', ...args);
  return c.json({ users: rows.map((u: any) => ({ ...u, active: Boolean(u.active) })) });
});

admin.patch('/users/:id', async (c) => {
  const b = await body(c, z.object({ active: z.boolean() }));
  const id = c.req.param('id');
  if (id === c.var.user.id) throw badRequest('No puedes desactivar tu propia cuenta.');
  const n = await run(c.env.DB, 'UPDATE users SET active = ? WHERE id = ?', b.active ? 1 : 0, id);
  if (!n) throw notFound();
  if (!b.active) await run(c.env.DB, 'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', now(), id);
  await audit(c.env, c.var.user.id, b.active ? 'usuario_activado' : 'usuario_desactivado', 'user', id);
  return c.json({ ok: true });
});

admin.get('/audit', async (c) => {
  const rows = await all(
    c.env.DB,
    `SELECT a.id, a.action, a.entity, a.entity_id AS entityId, a.data_json AS data, a.created_at AS createdAt, u.nombres AS actor
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 100`,
  );
  return c.json({ audit: rows });
});

// Indexa las políticas y preguntas frecuentes en Vectorize para el asistente
admin.post('/assistant/reindex', async (c) => {
  const n = await reindexFaq(c.env);
  await audit(c.env, c.var.user.id, 'faq_reindexada', 'vectorize', null, { n });
  return c.json({ ok: true, indexed: n });
});
