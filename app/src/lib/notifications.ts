import { router } from 'expo-router';

/**
 * Abre la pantalla que corresponde a un aviso. La usan la bandeja de notificaciones y el toque en una
 * notificación push del panel del celular, para que ambos lleven al mismo lugar.
 */
export function openNotification(kind: string, data: Record<string, unknown> | null | undefined, role: string | undefined) {
  const d = data ?? {};
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : undefined);
  const reservationId = str('reservationId');
  const sedeId = str('sedeId');
  const withdrawalId = str('withdrawalId');
  if (reservationId && role === 'conductor') router.push(`/reserva/${reservationId}`);
  else if (sedeId && role === 'admin' && kind === 'sede_pendiente') router.push(`/admin/sede/${sedeId}`);
  else if (sedeId && role === 'anfitrion' && kind.startsWith('sede_')) router.push(`/anfitrion/sede/${sedeId}`);
  else if (withdrawalId && role === 'anfitrion') router.navigate('/finanzas');
  else if (withdrawalId && role === 'admin') router.navigate('/liquidaciones');
  else if (role === 'anfitrion' || role === 'operador') router.navigate('/operacion');
  else router.push('/notificaciones');
}
