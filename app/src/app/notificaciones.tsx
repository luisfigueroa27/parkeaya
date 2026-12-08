import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { AppNotification } from '@/lib/types';
import { Empty, Loading, Screen, TopBar, Txt, type IconName } from '@/components/ui';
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
    const d = n.data ?? {};
    if (d.reservationId && user?.role === 'conductor') router.push(`/reserva/${d.reservationId}`);
    else if (d.sedeId && user?.role === 'admin' && n.kind === 'sede_pendiente') router.push(`/admin/sede/${d.sedeId}`);
    else if (d.sedeId && user?.role === 'anfitrion' && n.kind.startsWith('sede_')) router.push(`/anfitrion/sede/${d.sedeId}`);
    else if (d.withdrawalId && user?.role === 'anfitrion') router.navigate('/finanzas');
    else if (d.withdrawalId && user?.role === 'admin') router.navigate('/liquidaciones');
    else if (user?.role === 'anfitrion' || user?.role === 'operador') router.navigate('/operacion');
  };

  const list = q.data?.notifications ?? [];
  return (
    <Screen>
      <TopBar title="Notificaciones" />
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
