import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth, useUser } from '@/lib/auth';
import { openNotification } from '@/lib/notifications';
import { pushSupported, registerThisDevice } from '@/lib/push';

/**
 * Conecta la app con las notificaciones push:
 * 1. Con sesión iniciada, registra el token de este celular en el API (en cada apertura).
 * 2. Si llega un aviso con la app abierta, actualiza la campana y la bandeja.
 * 3. Al tocar un aviso del panel (app abierta, en segundo plano o cerrada), abre la pantalla que corresponde.
 * Se monta dentro del navegador, cuando la app ya puede navegar.
 */
export function PushBridge() {
  const user = useUser();
  const qc = useQueryClient();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!pushSupported || !user) return;
    registerThisDevice().catch((err) => console.warn('No se pudo registrar el celular para recibir avisos', err));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pushSupported) return;
    const sub = Notifications.addNotificationReceivedListener(() => {
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    });
    return () => sub.remove();
  }, [qc]);

  useEffect(() => {
    if (!pushSupported) return;
    const open = (r: Notifications.NotificationResponse) => {
      const id = r.notification.request.identifier;
      if (handled.current === id) return;
      handled.current = id;
      const data = (r.notification.request.content.data ?? {}) as Record<string, unknown>;
      const role = useAuth.getState().session?.user.role;
      if (role) openNotification(typeof data.kind === 'string' ? data.kind : '', data, role);
      Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    // La app se abrió tocando un aviso (estaba cerrada)
    Notifications.getLastNotificationResponseAsync()
      .then((r) => r && open(r))
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  return null;
}
