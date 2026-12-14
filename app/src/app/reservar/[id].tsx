import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useConfig } from '@/lib/hooks';
import { dateKey, dayLabel, fromDateKey, hour, lima, pad, soles, duration } from '@/lib/format';
import type { Reservation, SedeDetail, Vehicle } from '@/lib/types';
import { Banner, Button, Card, Chip, ChipRow, Empty, KV, Loading, Screen, Section, Segmented, Stepper, StickyFooter, TopBar, Txt } from '@/components/ui';
import { VehicleIcon } from '@/components/brand';
import { C, R, S } from '@/theme';

type Mode = 'hora' | 'dia';
const NOW = 'ahora';

interface Quote {
  startAt: number;
  endAt: number;
  units: number;
  amountCents: number;
  available: number;
  freeSpaces: { id: string; label: string }[];
  pooledFree: number;
}

function hourSlots(sede: SedeDetail, day: string): string[] {
  const d = lima(fromDateKey(day)).dow;
  const sch = sede.schedule.is24h ? { open: '00:00', close: '24:00', closed: false } : sede.schedule.days[d]!;
  if (sch.closed) return [];
  const [oh, om] = sch.open.split(':').map(Number);
  const [ch, cm] = sch.close.split(':').map(Number);
  const out: string[] = [];
  const today = day === dateKey(Date.now());
  const now = lima(Date.now());
  const nowMin = now.hh * 60 + now.mm;
  for (let m = oh! * 60 + om!; m <= ch! * 60 + cm! - 60; m += 30) {
    if (today && m <= nowMin) continue;
    out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  }
  return out;
}

export default function Reservar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useUser();
  const holdMinutes = useConfig().data?.rules.holdMinutes ?? 5;
  const sedeQ = useQuery({ queryKey: ['sede', id], queryFn: () => api<{ sede: SedeDetail }>(`/sedes/${id}`) });
  const vehQ = useQuery({ queryKey: ['vehicles'], queryFn: () => api<{ vehicles: Vehicle[] }>('/me/vehicles'), enabled: !!user });
  const sede = sedeQ.data?.sede;

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => dateKey(Date.now() + i * 86_400_000)), []);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('hora');
  const [day, setDay] = useState(days[0]!);
  const [slot, setSlot] = useState<string | null>(NOW);
  const [hours, setHours] = useState(2);
  const [endDay, setEndDay] = useState(days[0]!);
  const [spaceId, setSpaceId] = useState<string | null>(null);

  const accepted = new Set(sede?.tipos.map((t) => t.vehicleTypeId));
  const vehicles = (vehQ.data?.vehicles ?? []).filter((v) => v.active);
  useEffect(() => {
    if (!vehicleId && vehicles.length && sede) {
      const ok = vehicles.filter((v) => accepted.has(v.vehicleTypeId));
      setVehicleId((ok.find((v) => v.vehicleTypeId === 'vt_auto') ?? ok[0])?.id ?? null);
    }
  }, [vehicles.length, sede]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (sede?.modes === 'dia') setMode('dia');
  }, [sede?.modes]);

  const slots = sede ? hourSlots(sede, day) : [];
  const canNow = !!sede?.isOpenNow && day === days[0];
  useEffect(() => {
    if (!sede) return;
    const valid = slot === NOW ? canNow : !!slot && slots.includes(slot);
    if (!valid) setSlot(canNow ? NOW : slots[0] ?? null);
  }, [day, sede, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (endDay < day) setEndDay(day);
  }, [day, endDay]);

  const start = slot === NOW ? Date.now() : slot ? fromDateKey(day, Number(slot.slice(0, 2)), Number(slot.slice(3))) : null;
  const payload =
    vehicleId && sede
      ? mode === 'hora'
        ? start
          ? { sedeId: sede.id, vehicleId, mode, start: slot === NOW ? Math.floor(Date.now() / 60000) * 60000 : start, hours }
          : null
        : { sedeId: sede.id, vehicleId, mode, startDate: day, endDate: endDay }
      : null;
  const quoteKey = payload ? JSON.stringify({ ...payload, start: 'start' in payload && slot === NOW ? 'now' : 'start' in payload ? payload.start : undefined }) : '';

  const quote = useQuery({
    queryKey: ['quote', quoteKey],
    queryFn: () => api<Quote>('/reservations/quote', { body: payload }),
    enabled: !!payload,
    retry: false,
  });

  const create = useMutation({
    mutationFn: () => api<{ reservation: Reservation; payUrl: string }>('/reservations', { body: { ...payload, ...(spaceId ? { spaceId } : {}) } }),
    onSuccess: (r) => router.replace({ pathname: '/pago', params: { url: r.payUrl, reservationId: r.reservation.id } }),
  });

  if (!user) {
    return (
      <Screen>
        <TopBar title="Reservar" />
        <Empty icon="log-in-outline" title="Inicia sesión para reservar" action={<Button title="Iniciar sesión" onPress={() => router.replace({ pathname: '/login', params: { next: `/reservar/${id}` } })} full={false} />} />
      </Screen>
    );
  }
  if (user.role !== 'conductor') {
    return (
      <Screen>
        <TopBar title="Reservar" />
        <Empty icon="person-outline" title="Las reservas son para cuentas de conductor" text="Crea una cuenta de conductor para reservar espacios." />
      </Screen>
    );
  }
  if (sedeQ.isLoading || vehQ.isLoading || !sede) return <Loading />;

  const modes: { key: Mode; label: string }[] = [
    ...(sede.modes !== 'dia' ? [{ key: 'hora' as Mode, label: 'Por horas' }] : []),
    ...(sede.modes !== 'hora' ? [{ key: 'dia' as Mode, label: 'Por días' }] : []),
  ];
  const vehicleType = vehicles.find((v) => v.id === vehicleId)?.vehicleTypeId;
  const tipo = sede.tipos.find((t) => t.vehicleTypeId === vehicleType);
  const spaces = quote.data?.freeSpaces ?? [];

  return (
    <Screen
      edges={['top']}
      footer={
        <StickyFooter>
          {create.isError ? <Txt v="small" color={C.danger}>{errorMessage(create.error)}</Txt> : null}
          <Button
            title={quote.data ? `Reservar y pagar ${soles(quote.data.amountCents)}` : 'Reservar y pagar'}
            icon="lock-closed"
            disabled={!quote.data || quote.data.available <= 0}
            loading={create.isPending}
            onPress={() => create.mutate()}
          />
          <Txt v="caption" center>
            Retenemos tu espacio {holdMinutes} minutos mientras pagas con tarjeta o Yape.
          </Txt>
        </StickyFooter>
      }
    >
      <TopBar title="Reservar" subtitle={sede.name} />

      <Section title="Vehículo" style={{ marginTop: S.sm }} action={<Chip label="Agregar" icon="add" onPress={() => router.push('/vehiculos')} />}>
        {vehicles.length ? (
          <View style={{ gap: S.sm }}>
            {vehicles.map((v) => {
              const ok = accepted.has(v.vehicleTypeId);
              const on = v.id === vehicleId;
              return (
                <Pressable
                  key={v.id}
                  disabled={!ok}
                  onPress={() => setVehicleId(v.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: !ok }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.md, borderRadius: R.card, borderWidth: on ? 2 : 1, borderColor: on ? C.anil : C.line, backgroundColor: C.surface, opacity: ok ? 1 : 0.5 }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: R.tile, backgroundColor: C.anilSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <VehicleIcon name={v.icon} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyStrong">{v.plate}</Txt>
                    <Txt v="caption">{ok ? `${v.vehicleTypeName}${v.alias ? `, ${v.alias}` : ''}` : `${v.vehicleTypeName}: esta cochera no lo acepta`}</Txt>
                  </View>
                  <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? C.anil : C.faint} />
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Banner tone="warn" title="Registra tu vehículo" text="Necesitas al menos un vehículo con placa para reservar." action={<Button title="Agregar vehículo" size="sm" variant="dark" full={false} onPress={() => router.push('/vehiculos')} />} />
        )}
      </Section>

      {modes.length > 1 ? (
        <View style={{ marginTop: S.xl }}>
          <Segmented<Mode> value={mode} onChange={setMode} options={modes} />
        </View>
      ) : null}

      <Section title={mode === 'hora' ? 'Día de ingreso' : 'Fecha de ingreso'}>
        <ChipRow>
          {days.map((d) => (
            <Chip key={d} label={dayLabel(fromDateKey(d))} selected={day === d} onPress={() => setDay(d)} />
          ))}
        </ChipRow>
      </Section>

      {mode === 'hora' ? (
        <>
          <Section title="Hora de ingreso">
            {slots.length || canNow ? (
              <ChipRow scroll={false}>
                {canNow ? <Chip label="Ahora" icon="flash" selected={slot === NOW} onPress={() => setSlot(NOW)} /> : null}
                {slots.map((s) => (
                  <Chip key={s} label={s} selected={slot === s} onPress={() => setSlot(s)} />
                ))}
              </ChipRow>
            ) : (
              <Txt v="small">La cochera no atiende ese día. Elige otra fecha.</Txt>
            )}
          </Section>
          <Section title="Duración">
            <Card style={{ alignItems: 'center' }}>
              <Stepper value={hours} onChange={setHours} min={1} max={12} suffix="h" />
              {tipo ? <Txt v="caption" style={{ marginTop: 6 }}>{soles(tipo.priceHourCents, true)} por hora</Txt> : null}
            </Card>
          </Section>
        </>
      ) : (
        <Section title="Fecha de salida">
          <ChipRow>
            {days
              .filter((d) => d >= day)
              .map((d) => (
                <Chip key={d} label={dayLabel(fromDateKey(d))} selected={endDay === d} onPress={() => setEndDay(d)} />
              ))}
          </ChipRow>
          {!sede.allowsOvernight ? <Txt v="caption">Esta cochera no permite dejar el vehículo de noche: solo reservas de un día.</Txt> : null}
        </Section>
      )}

      {spaces.length > 0 ? (
        <Section title="Espacio">
          <ChipRow scroll={false}>
            <Chip label="Asignar automáticamente" selected={!spaceId} onPress={() => setSpaceId(null)} />
            {spaces.map((sp) => (
              <Chip key={sp.id} label={sp.label} selected={spaceId === sp.id} onPress={() => setSpaceId(sp.id)} />
            ))}
          </ChipRow>
        </Section>
      ) : null}

      <Section title="Resumen">
        {quote.isFetching && !quote.data ? (
          <Loading />
        ) : quote.isError ? (
          <Banner tone="bad" title="No se puede reservar así" text={errorMessage(quote.error)} />
        ) : quote.data ? (
          <Card>
            <KV k="Ingreso" v={`${dayLabel(quote.data.startAt)} ${hour(quote.data.startAt)}`} />
            <KV k="Salida" v={`${dayLabel(quote.data.endAt)} ${hour(quote.data.endAt)}`} />
            <KV k="Duración" v={mode === 'hora' ? duration(quote.data.endAt - quote.data.startAt) : `${quote.data.units} día${quote.data.units > 1 ? 's' : ''}`} />
            <KV k="Espacios libres" v={quote.data.available > 0 ? String(quote.data.available) : 'Ninguno'} />
            <KV k="Total" v={soles(quote.data.amountCents)} strong last />
            {quote.data.available <= 0 ? <Banner tone="warn" title="No quedan espacios en ese horario" text="Prueba otra hora o una cochera cercana." /> : null}
          </Card>
        ) : (
          <Txt v="small">Elige vehículo y horario para ver el precio.</Txt>
        )}
        <Txt v="caption">Puedes cancelar hasta 1 hora antes del ingreso y recibir el 80 % de vuelta.</Txt>
      </Section>
    </Screen>
  );
}
