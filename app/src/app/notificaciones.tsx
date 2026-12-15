import { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { AppNotification } from '@/lib/types';
import { openNotification } from '@/lib/notifications';
import { openSystemSettings, pushStatus, registerThisDevice, type PushStatus } from '@/lib/push';
import { Banner, Button, Empty, Loading, Screen, TopBar, Txt, type IconName } from '@/components/ui';
import { C, R, S } from '@/theme';

const ICONS: Record<string, IconName> = {
  nueva_reserva: 'calendar',
  reserva_confirmada: 'checkmark-circle',
  reserva_cancelada: 'close-circle',
  reserva_ampliada: 'time',
  entrada: 'enter',
  salida: 'exit',
  capacidad: 'warning',
  pago_fallido: 'card',
  sede_pendiente: 'business',
  sede_aprobada: 'shield-checkmark',
  sede_rechazada: 'alert-circle',
  liquidacion_pagada: 'cash',
  ampliar: 'hourglass',
  retiro: 'alarm',
  entrada_pendiente: 'alarm',
};

export default function Notificaciones() {
  const user = useUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ notifications: AppNotification[] }>('/me/notifications') });

  useEffect(() => {
    if (q.data?.notifications.some((n) => !n.read)) {
      api('/me/notifications/read', { body: {} }).then(() => qc.invalidateQueries({ queryKey: ['me'] }));
    }
  }, [q.data, qc]);

  const go = (n: AppNotification) => {
    // Dentro de la bandeja no se vuelve a abrir la bandeja
    if (n.data && (n.data.reservationId || n.data.sedeId || n.data.withdrawalId || user?.role === 'anfitrion' || user?.role === 'operador')) {
      openNotification(n.kind, n.data, user?.role);
    }
  };

  // Estado del permiso del celular: si está apagado, se ofrece activarlo
  const [push, setPush] = useState<PushStatus>('unsupported');
  useEffect(() => {
    const refresh = () => pushStatus().then(setPush).catch(() => undefined);
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, []);
  const enablePush = async () => {
    if (push === 'denied') return openSystemSettings();
    await registerThisDevice().catch(() => false);
    setPush(await pushStatus());
    qc.invalidateQueries({ queryKey: ['me'] });
  };

  const list = q.data?.notifications ?? [];
  return (
    <Screen>
      <TopBar title="Notificaciones" />
      {push === 'undetermined' || push === 'denied' ? (
        <View style={{ marginBottom: S.md }}>
          <Banner
            tone="warn"
            icon="notifications-off-outline"
            title="Las notificaciones del celular están apagadas"
            text="Actívalas para recibir avisos de tus reservas y pagos aunque la app esté cerrada."
            action={<Button title={push === 'denied' ? 'Abrir ajustes' : 'Activar notificaciones'} size="sm" full={false} onPress={enablePush} />}
          />
        </View>
      ) : null}
      {q.isLoading ? (
        <Loading />
      ) : list.length ? (
        <View style={{ gap: S.sm }}>
          {list.map((n) => (
            <Pressable key={n.id} onPress={() => go(n)} style={{ flexDirection: 'row', gap: S.md, padding: S.lg, backgroundColor: n.read ? C.surface : C.anilSoft, borderRadius: R.card, borderWidth: 1, borderColor: C.line }}>
              <Ionicons name={ICONS[n.kind] ?? 'notifications'} size={22} color={n.kind.includes('cancel') || n.kind.includes('rechaz') || n.kind === 'pago_fallido' ? C.carmin : C.anil} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyStrong">{n.title}</Txt>
                <Txt v="small">{n.body}</Txt>
              </View>
              <Txt v="caption">{timeAgo(n.createdAt)}</Txt>
            </Pressable>
          ))}
        </View>
      ) : (
        <Empty icon="notifications-outline" title="Sin notificaciones" text="Aquí verás confirmaciones, cancelaciones y avisos de tus reservas." />
      )}
    </Screen>
  );
}
