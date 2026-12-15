import type { Env } from '../env';

/**
 * Servicio de notificaciones push de Expo. Expo entrega a FCM (Android) o APNs (iOS), y el sistema
 * operativo las muestra en el panel aunque la app esté cerrada.
 * Documentación: https://docs.expo.dev/push-notifications/sending-notifications/
 */
const EXPO_PUSH = 'https://exp.host/--/api/v2/push';
const SEND_CHUNK = 100; // máximo de mensajes por solicitud
const RECEIPT_CHUNK = 1000; // máximo de recibos por consulta

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
  /** Segundos que Expo/FCM reintentan si el celular está apagado. */
  ttl?: number;
}

export type ExpoTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };
export type ExpoReceipt = { status: 'ok' } | { status: 'error'; message: string; details?: { error?: string } };

export const isExpoPushToken = (t: string) => /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$/.test(t);

function headers(env: Env) {
  const h: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' };
  // Opcional: con "Enhanced Security for Push Notifications" activado en expo.dev, Expo exige este token
  if (env.EXPO_ACCESS_TOKEN) h.authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
  return h;
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Envía los mensajes y devuelve un ticket por mensaje, en el mismo orden. Lanza si Expo no responde (la cola reintenta). */
export async function sendExpoPush(env: Env, messages: ExpoMessage[]): Promise<ExpoTicket[]> {
  const tickets: ExpoTicket[] = [];
  for (const part of chunks(messages, SEND_CHUNK)) {
    const r = await fetch(`${EXPO_PUSH}/send`, { method: 'POST', headers: headers(env), body: JSON.stringify(part) });
    const j = (await r.json().catch(() => ({}))) as { data?: ExpoTicket[]; errors?: { message?: string }[] };
    if (!r.ok || !Array.isArray(j.data)) throw new Error(`Expo push respondió ${r.status}: ${j.errors?.[0]?.message ?? 'sin detalle'}`);
    tickets.push(...j.data);
  }
  return tickets;
}

/** Recibos de entrega de tickets anteriores (Expo los guarda 24 h). */
export async function getExpoReceipts(env: Env, ids: string[]): Promise<Record<string, ExpoReceipt>> {
  const out: Record<string, ExpoReceipt> = {};
  for (const part of chunks(ids, RECEIPT_CHUNK)) {
    const r = await fetch(`${EXPO_PUSH}/getReceipts`, { method: 'POST', headers: headers(env), body: JSON.stringify({ ids: part }) });
    const j = (await r.json().catch(() => ({}))) as { data?: Record<string, ExpoReceipt> };
    if (!r.ok || !j.data) throw new Error(`Expo receipts respondió ${r.status}`);
    Object.assign(out, j.data);
  }
  return out;
}
