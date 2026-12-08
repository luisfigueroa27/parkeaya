import { useState } from 'react';
import { Linking, Platform, RefreshControl, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { STATUS_LABELS, dayLabel, hour, soles, duration, statusTone } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import type { Reservation } from '@/lib/types';
import { Banner, Button, Card, ErrorState, KV, Loading, Pill, Screen, Section, Stepper, TopBar, Txt } from '@/components/ui';
import { confirmDialog, toast } from '@/components/Dialog';
import { C, F, R, S } from '@/theme';

export default function ReservaDetalle() {
  const { id, nuevo } = useLocalSearchParams<{ id: string; nuevo?: string }>();
  const qc = useQueryClient();
  const now = useNow(1000);
  const [extendOpen, setExtendOpen] = useState(false);
  const [extHours, setExtHours] = useState(1);
  const q = useQuery({
    queryKey: ['reservation', id],
    queryFn: () => api<{ reservation: Reservation }>(`/reservations/${id}`),
    refetchInterval: 30_000,
  });
  const r = q.data?.reservation;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['reservation', id] });
    qc.invalidateQueries({ queryKey: ['reservations'] });
  };

  const cancel = useMutation({
    mutationFn: () => api<{ refundCents: number }>(`/reservations/${id}/cancel`, { method: 'POST' }),
    onSuccess: (d) => {
      toast(d.refundCents ? `Reserva cancelada. Te devolveremos ${soles(d.refundCents)}.` : 'Reserva cancelada.');
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const pay = useMutation({
    mutationFn: () => api<{ payUrl: string }>(`/reservations/${id}/pay`, { method: 'POST' }),
    onSuccess: (d) => router.push({ pathname: '/pago', params: { url: d.payUrl, reservationId: id } }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const extQuote = useQuery({
    queryKey: ['extend-quote', id, extHours],
    queryFn: () => api<{ amountCents: number; newEndAt: number; available: boolean }>(`/reservations/${id}/extend/quote?hours=${extHours}`),
    enabled: extendOpen,
    retry: false,
  });
  const extend = useMutation({
    mutationFn: () => api<{ payUrl: string }>(`/reservations/${id}/extend`, { body: { hours: extHours } }),
    onSuccess: (d) => {
      setExtendOpen(false);
      router.push({ pathname: '/pago', params: { url: d.payUrl, reservationId: id, kind: 'ampliacion' } });
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  if (q.isLoading) return <Loading />;
  if (q.isError || !r) return <Screen><TopBar title="Reserva" /><ErrorState error={q.error} onRetry={() => q.refetch()} /></Screen>;

  const holdLeft = r.holdExpiresAt ? Math.max(0, r.holdExpiresAt - now) : 0;
  const directions = () => {
    if (!r.sede) return;
    Linking.openURL(
      Platform.select({ ios: `http://maps.apple.com/?daddr=${r.sede.lat},${r.sede.lng}`, default: `https://www.google.com/maps/dir/?api=1&destination=${r.sede.lat},${r.sede.lng}` }),
    );
  };

  const askCancel = async () => {
    const ok = await confirmDialog({
      title: '¿Cancelar la reserva?',
      message:
        r.status === 'pendiente_pago'
          ? 'Liberaremos el espacio retenido. No se hizo ningún cobro.'
          : r.actions.refundIfCancelCents > 0
            ? `Te devolveremos ${soles(r.actions.refundIfCancelCents)} (80 %) en 2 a 3 días hábiles.`
            : 'Falta menos de una hora para el ingreso: no corresponde devolución.',
      confirmText: 'Sí, cancelar',
      cancelText: 'Mantener reserva',
      destructive: true,
    });
    if (ok) cancel.mutate();
  };

  const active = ['confirmada', 'en_curso', 'pendiente_pago', 'procesando_pago'].includes(r.status);

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.anil} />}>
      <TopBar title="Tu reserva" onBack={() => (router.canGoBack() ? router.back() : router.replace('/reservas'))} />
      {nuevo && r.status === 'confirmada' ? (
        <View style={{ marginBottom: S.lg }}>
          <Banner tone="ok" title="¡Reserva confirmada!" text="Te enviamos los detalles por correo. Muestra el código o tu placa al llegar." />
        </View>
      ) : null}

      {/* Ticket: el código es lo que se muestra al llegar a la cochera (sin QR, RF-073) */}
      <View style={{ backgroundColor: C.anil, borderRadius: R.sheet, overflow: 'hidden' }}>
        <View style={{ padding: S.xl, gap: S.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: F.bodySemi, fontSize: 13 }}>Código de reserva</Text>
            <Pill label={STATUS_LABELS[r.status] ?? r.status} tone={r.status === 'en_curso' ? 'warn' : statusTone(r.status) === 'dark' ? 'neutral' : statusTone(r.status)} />
          </View>
          <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 38, letterSpacing: 2 }} selectable>
            {r.code}
          </Text>
          <Text style={{ color: '#fff', fontFamily: F.displayMedium, fontSize: 18 }}>{r.sede?.name}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: F.body, fontSize: 14 }}>{r.sede?.address}</Text>
        </View>
        {/* Corte de ticket */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.piedra, marginLeft: -11 }} />
          <View style={{ flex: 1, borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.3)' }} />
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.piedra, marginRight: -11 }} />
        </View>
        <View style={{ padding: S.xl, flexDirection: 'row', gap: S.xl }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontFamily: F.bodyMedium, fontSize: 12 }}>Ingreso</Text>
            <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 20 }}>{hour(r.startAt)}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontFamily: F.body, fontSize: 13 }}>{dayLabel(r.startAt)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontFamily: F.bodyMedium, fontSize: 12 }}>Salida</Text>
            <Text style={{ color: '#fff', fontFamily: F.display, fontSize: 20 }}>{hour(r.endAt)}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontFamily: F.body, fontSize: 13 }}>{dayLabel(r.endAt)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontFamily: F.bodyMedium, fontSize: 12 }}>Placa</Text>
            <Text style={{ color: C.retama, fontFamily: F.display, fontSize: 20 }}>{r.plate}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontFamily: F.body, fontSize: 13 }}>{r.vehicleType?.name}</Text>
          </View>
        </View>
      </View>

      {r.status === 'pendiente_pago' && holdLeft > 0 ? (
        <View style={{ marginTop: S.lg, gap: S.sm }}>
          <Banner tone="warn" title={`Completa el pago en ${Math.floor(holdLeft / 60000)}:${String(Math.floor((holdLeft % 60000) / 1000)).padStart(2, '0')}`} text="Tu espacio está retenido. Si no pagas a tiempo, se libera." />
          <Button title="Pagar ahora" icon="card" onPress={() => pay.mutate()} loading={pay.isPending} />
        </View>
      ) : null}
      {r.status === 'expirada' ? (
        <View style={{ marginTop: S.lg }}>
          <Banner tone="bad" title="La retención venció" text="No se realizó ningún cobro. Puedes volver a reservar." action={r.sede ? <Button title="Reservar de nuevo" size="sm" variant="dark" full={false} onPress={() => router.replace(`/reservar/${r.sede!.id}`)} /> : undefined} />
        </View>
      ) : null}
      {r.status === 'cancelada' ? (
        <View style={{ marginTop: S.lg }}>
          <Banner tone="info" title="Reserva cancelada" text={r.refundCents ? `Devolución de ${soles(r.refundCents)} en 2 a 3 días hábiles.` : 'No correspondió devolución.'} />
        </View>
      ) : null}

      <Section title="Detalle">
        <Card>
          <KV k="Modalidad" v={r.mode === 'hora' ? `Por horas (${duration(r.endAt - r.startAt)})` : 'Por días'} />
          {r.spaceLabel ? <KV k="Espacio" v={r.spaceLabel} /> : null}
          {r.entry ? <KV k="Ingresó" v={`${dayLabel(r.entry.enteredAt)} ${hour(r.entry.enteredAt)}`} /> : null}
          {r.entry?.exitedAt ? <KV k="Salió" v={`${dayLabel(r.entry.exitedAt)} ${hour(r.entry.exitedAt)}`} /> : null}
          {r.entry?.extraChargeCents ? <KV k="Cobro por retraso" v={soles(r.entry.extraChargeCents)} /> : null}
          {r.extensions.filter((x) => x.status === 'pagada').map((x) => <KV key={x.id} k={`Ampliación +${x.hours} h`} v={soles(x.amountCents)} />)}
          <KV k="Total pagado" v={soles(r.amountCents)} strong last />
        </Card>
        {active ? <Txt v="caption">Al llegar muestra este código o tu placa. Puedes ingresar desde 15 minutos antes.</Txt> : null}
      </Section>

      {extendOpen ? (
        <Section title="Ampliar reserva">
          <Card style={{ gap: S.md, alignItems: 'center' }}>
            <Stepper value={extHours} onChange={setExtHours} min={1} max={6} suffix="h" />
            {extQuote.isError ? (
              <Txt v="small" color={C.danger}>{errorMessage(extQuote.error)}</Txt>
            ) : extQuote.data ? (
              <Txt v="small" center>
                {extQuote.data.available
                  ? `Nueva salida ${dayLabel(extQuote.data.newEndAt)} ${hour(extQuote.data.newEndAt)} por ${soles(extQuote.data.amountCents)}`
                  : 'No hay espacio para ampliar ese tiempo.'}
              </Txt>
            ) : null}
            <Button title="Pagar ampliación" icon="time" onPress={() => extend.mutate()} loading={extend.isPending} disabled={!extQuote.data?.available} />
            <Button title="Cancelar" variant="ghost" onPress={() => setExtendOpen(false)} />
          </Card>
        </Section>
      ) : null}

      <View style={{ gap: S.sm, marginTop: S.xl }}>
        {active && r.sede ? <Button title="Cómo llegar" icon="navigate" variant="dark" onPress={directions} /> : null}
        {r.actions.canExtend && !extendOpen ? <Button title="Ampliar tiempo" icon="add-circle-outline" variant="outline" onPress={() => setExtendOpen(true)} /> : null}
        {r.actions.canCancel ? <Button title="Cancelar reserva" variant="danger" onPress={askCancel} loading={cancel.isPending} /> : null}
        {r.sede && !active ? <Button title="Ver la cochera" variant="ghost" onPress={() => router.push(`/cochera/${r.sede!.id}`)} /> : null}
      </View>
      {r.actions.canCancel && r.status === 'confirmada' ? (
        <View style={{ flexDirection: 'row', gap: 6, marginTop: S.md, alignItems: 'flex-start' }}>
          <Ionicons name="information-circle-outline" size={16} color={C.muted} />
          <Txt v="caption" style={{ flex: 1 }}>
            {r.actions.refundIfCancelCents > 0
              ? `Si cancelas ahora te devolvemos ${soles(r.actions.refundIfCancelCents)}. Desde 1 hora antes del ingreso ya no hay devolución.`
              : 'Falta menos de 1 hora para el ingreso: si cancelas no hay devolución.'}
          </Txt>
        </View>
      ) : null}
    </Screen>
  );
}
