import { useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useDebounced, useLiveAvailability, useNow } from '@/lib/hooks';
import { METHOD_LABELS, duration, hour, soles } from '@/lib/format';
import { useTicket } from '@/lib/ticketStore';
import type { Ticket } from '@/lib/types';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { C, R, S } from '@/theme';

interface Entry {
  id: string;
  ticketCode: string;
  plate: string;
  vehicleType: string;
  spaceLabel: string | null;
  enteredAt: number;
  reservation: { code: string; endAt: number } | null;
}

interface Summary {
  sede: { id: string; name: string; onsiteMethods: string[] };
  occupancy: { vehicleTypeId: string; name: string; capacity: number; available: number; occupied: number; priceHourCents: number }[];
  inside: Entry[];
  arrivals: { reservationId: string; code: string; plate: string; window: string; driver: string; startAt: number }[];
}

interface SearchResult {
  reservations: { reservationId: string; code: string; plate: string; status: string; window: string; driver: string }[];
  inside: Entry[];
}

export default function Operacion() {
  const qc = useQueryClient();
  const setTicket = useTicket((s) => s.set);
  const now = useNow(30_000);
  const sedes = useQuery({ queryKey: ['ops-sedes'], queryFn: () => api<{ sedes: { id: string; name: string }[] }>('/ops/sedes') });
  const [sedeId, setSedeId] = useState<string | null>(null);
  useEffect(() => {
    if (!sedeId && sedes.data?.sedes[0]) setSedeId(sedes.data.sedes[0].id);
  }, [sedes.data, sedeId]);

  const summary = useQuery({
    queryKey: ['ops-summary', sedeId],
    queryFn: () => api<Summary>(`/ops/${sedeId}/summary`),
    enabled: !!sedeId,
    refetchInterval: 30_000,
  });
  useLiveAvailability(sedeId ?? undefined, () => summary.refetch());

  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 300);
  const search = useQuery({
    queryKey: ['ops-search', sedeId, dq],
    queryFn: () => api<SearchResult>(`/ops/${sedeId}/search?q=${encodeURIComponent(dq)}`),
    enabled: !!sedeId && dq.length >= 2,
  });

  const [mismatch, setMismatch] = useState<string | null>(null);
  const [observed, setObserved] = useState('');
  const [dni, setDni] = useState('');
  const [walkin, setWalkin] = useState(false);
  const [wPlate, setWPlate] = useState('');
  const [wType, setWType] = useState<string | null>(null);
  const [wPhone, setWPhone] = useState('');
  const [exiting, setExiting] = useState<Entry | null>(null);
  const [method, setMethod] = useState<string | null>(null);

  const done = (t: Ticket, msg: string) => {
    toast(msg);
    qc.invalidateQueries({ queryKey: ['ops-summary', sedeId] });
    qc.invalidateQueries({ queryKey: ['ops-search'] });
    setTicket(t);
    router.push('/ticket');
  };

  const entry = useMutation({
    mutationFn: (reservationId: string) =>
      api<{ ticket: Ticket }>(`/ops/${sedeId}/entries`, {
        body: { reservationId, ...(mismatch === reservationId && observed ? { observedPlate: observed, driverDni: dni || undefined } : {}) },
      }),
    onSuccess: (r) => {
      setMismatch(null);
      setQ('');
      done(r.ticket, 'Entrada registrada');
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const walk = useMutation({
    mutationFn: () => api<{ ticket: Ticket }>(`/ops/${sedeId}/walkins`, { body: { plate: wPlate, vehicleTypeId: wType, ...(wPhone ? { phone: wPhone } : {}) } }),
    onSuccess: (r) => {
      setWalkin(false);
      setWPlate('');
      setWPhone('');
      done(r.ticket, 'Ingreso sin reserva registrado');
    },
  });
  const quote = useQuery({
    queryKey: ['exit-quote', exiting?.id],
    queryFn: () => api<{ amountCents: number; detail: string; minutes: number }>(`/ops/entries/${exiting!.id}/exit-quote`),
    enabled: !!exiting,
  });
  const exit = useMutation({
    mutationFn: () => api<{ ticket: Ticket }>(`/ops/entries/${exiting!.id}/exit`, { body: method ? { paymentMethod: method } : {} }),
    onSuccess: (r) => {
      setExiting(null);
      setMethod(null);
      done(r.ticket, 'Salida registrada');
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  if (sedes.isLoading) return <Loading />;
  if (!sedes.data?.sedes.length) {
    return (
      <Screen>
        <View style={{ paddingTop: S.lg }}>
          <Txt v="hero">Operación</Txt>
        </View>
        <Empty icon="business-outline" title="No hay sedes aprobadas para operar" text="Cuando tu sede sea aprobada podrás registrar entradas y salidas aquí." />
      </Screen>
    );
  }
  const s = summary.data;
  const methods = s?.sede.onsiteMethods ?? ['efectivo'];

  const entryRow = (e: Entry, showExit = true) => (
    <Card key={e.id} style={{ gap: S.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
        <View style={{ flex: 1 }}>
          <Txt v="h3">{e.plate}</Txt>
          <Txt v="caption">
            {e.vehicleType}
            {e.spaceLabel ? `, espacio ${e.spaceLabel}` : ''}, desde {hour(e.enteredAt)} ({duration(now - e.enteredAt)})
          </Txt>
        </View>
        {e.reservation ? <Pill label={`Reserva hasta ${hour(e.reservation.endAt)}`} tone={e.reservation.endAt < now ? 'bad' : 'ok'} /> : <Pill label="Sin reserva" tone="warn" />}
      </View>
      {showExit ? <Button title="Registrar salida" size="md" variant="outline" icon="exit-outline" onPress={() => { setExiting(e); setMethod(null); }} /> : null}
    </Card>
  );

  return (
    <Screen refreshControl={<RefreshControl refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()} tintColor={C.anil} />}>
      <View style={{ paddingTop: S.lg, gap: S.md }}>
        <Txt v="hero">Operación</Txt>
        {sedes.data.sedes.length > 1 ? (
          <ChipRow>
            {sedes.data.sedes.map((x) => (
              <Chip key={x.id} label={x.name} selected={sedeId === x.id} onPress={() => setSedeId(x.id)} />
            ))}
          </ChipRow>
        ) : (
          <Txt v="small">{sedes.data.sedes[0]!.name}</Txt>
        )}
      </View>

      {s ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginTop: S.lg }}>
          {s.occupancy.map((o) => {
            const ratio = o.capacity ? o.occupied / o.capacity : 0;
            return (
              <View key={o.vehicleTypeId} style={{ flexGrow: 1, flexBasis: 140, backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: S.lg, gap: 6 }}>
                <Txt v="caption">{o.name}</Txt>
                <Txt v="h2">
                  {o.available} <Txt v="small">libres de {o.capacity}</Txt>
                </Txt>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: C.piedra, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, ratio * 100)}%`, height: 6, backgroundColor: ratio >= 0.8 ? C.carmin : C.anil }} />
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Loading />
      )}

      {exiting ? (
        <Section title={`Salida de ${exiting.plate}`}>
          <Card style={{ gap: S.md }}>
            {quote.isLoading ? (
              <Loading />
            ) : quote.data ? (
              <>
                <Txt v="h1">{soles(quote.data.amountCents)}</Txt>
                <Txt v="small">
                  {quote.data.detail}. Tiempo dentro: {duration(quote.data.minutes * 60_000)}.
                </Txt>
                {quote.data.amountCents > 0 ? (
                  <>
                    <Txt v="smallStrong">Medio de pago</Txt>
                    <ChipRow scroll={false}>
                      {methods.map((m) => (
                        <Chip key={m} label={METHOD_LABELS[m] ?? m} selected={method === m} onPress={() => setMethod(m)} />
                      ))}
                    </ChipRow>
                  </>
                ) : null}
              </>
            ) : null}
            <Button title="Confirmar salida" icon="checkmark" onPress={() => exit.mutate()} loading={exit.isPending} disabled={!quote.data || (quote.data.amountCents > 0 && !method)} />
            <Button title="Cancelar" variant="ghost" onPress={() => setExiting(null)} />
          </Card>
        </Section>
      ) : null}

      <Section title="Buscar vehículo o reserva">
        <Field icon="search" value={q} onChangeText={(v) => setQ(v.toUpperCase())} placeholder="Placa o código (ABC-123, PY-…)" autoCapitalize="characters" />
        {dq.length >= 2 && search.data ? (
          <View style={{ gap: S.sm }}>
            {search.data.reservations.map((r) => (
              <Card key={r.reservationId} style={{ gap: S.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: S.md }}>
                  <View style={{ flex: 1 }}>
                    <Txt v="h3">{r.plate}</Txt>
                    <Txt v="caption">
                      {r.code}, {r.driver}
                    </Txt>
                    <Txt v="caption">{r.window}</Txt>
                  </View>
                  <Pill label={r.status === 'en_curso' ? 'Dentro' : 'Por llegar'} tone={r.status === 'en_curso' ? 'dark' : 'ok'} />
                </View>
                {r.status === 'confirmada' ? (
                  <>
                    {mismatch === r.reservationId ? (
                      <View>
                        <Field label="Placa que llegó" value={observed} onChangeText={(v) => setObserved(v.toUpperCase())} autoCapitalize="characters" />
                        <Field label="DNI del titular de la reserva" value={dni} onChangeText={(v) => setDni(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
                      </View>
                    ) : null}
                    <Button title="Registrar entrada" icon="enter-outline" size="md" onPress={() => entry.mutate(r.reservationId)} loading={entry.isPending} />
                    {mismatch !== r.reservationId ? (
                      <Button title="La placa no coincide" size="sm" variant="ghost" onPress={() => { setMismatch(r.reservationId); setObserved(''); setDni(''); }} />
                    ) : null}
                  </>
                ) : null}
              </Card>
            ))}
            {search.data.inside.map((e) => entryRow(e))}
            {!search.data.reservations.length && !search.data.inside.length ? <Txt v="small">Sin coincidencias. Si llegó sin reserva, regístralo abajo.</Txt> : null}
          </View>
        ) : null}
      </Section>

      <Section title="Ingreso sin reserva">
        {walkin ? (
          <Card style={{ gap: S.xs }}>
            <Field label="Placa" value={wPlate} onChangeText={(v) => setWPlate(v.toUpperCase())} autoCapitalize="characters" placeholder="ABC-123" />
            <Txt v="smallStrong">Tipo de vehículo</Txt>
            <ChipRow scroll={false}>
              {(s?.occupancy ?? []).map((o) => (
                <Chip key={o.vehicleTypeId} label={`${o.name} (${soles(o.priceHourCents, true)}/h)`} selected={wType === o.vehicleTypeId} disabled={o.available <= 0} onPress={() => setWType(o.vehicleTypeId)} />
              ))}
            </ChipRow>
            <View style={{ height: S.sm }} />
            <Field label="Celular para el ticket (opcional)" value={wPhone} onChangeText={(v) => setWPhone(v.replace(/\D/g, '').slice(0, 9))} keyboardType="phone-pad" />
            <Txt v="caption">Se cobra por bloques de 30 minutos: cada bloque iniciado vale media tarifa por hora.</Txt>
            {walk.isError ? <Banner tone="bad" title={errorMessage(walk.error)} /> : null}
            <View style={{ gap: S.sm, marginTop: S.sm }}>
              <Button title="Registrar ingreso" onPress={() => walk.mutate()} loading={walk.isPending} disabled={wPlate.length < 5 || !wType} />
              <Button title="Cancelar" variant="ghost" onPress={() => setWalkin(false)} />
            </View>
          </Card>
        ) : (
          <Button title="Registrar ingreso sin reserva" icon="add-circle-outline" variant="dark" onPress={() => setWalkin(true)} />
        )}
      </Section>

      <Section title={`Vehículos dentro (${s?.inside.length ?? 0})`}>
        {s?.inside.length ? s.inside.map((e) => entryRow(e)) : <Txt v="small">No hay vehículos dentro.</Txt>}
      </Section>

      <Section title="Llegadas de hoy">
        {s?.arrivals.length ? (
          s.arrivals.map((a) => (
            <Card key={a.reservationId} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
              <Ionicons name="time-outline" size={20} color={C.anil} />
              <View style={{ flex: 1 }}>
                <Txt v="bodyStrong">{a.plate}</Txt>
                <Txt v="caption">
                  {a.window}, {a.driver}
                </Txt>
              </View>
              <Button title="Entrada" size="sm" full={false} onPress={() => entry.mutate(a.reservationId)} />
            </Card>
          ))
        ) : (
          <Txt v="small">No hay más reservas por llegar hoy.</Txt>
        )}
      </Section>
    </Screen>
  );
}
