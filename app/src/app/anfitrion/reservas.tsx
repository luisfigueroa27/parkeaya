import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { STATUS_LABELS, dateKey, dayLabel, hour, soles, statusTone } from '@/lib/format';
import type { HostSede } from '@/lib/host';
import type { Reservation } from '@/lib/types';
import { Card, Chip, ChipRow, Empty, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { S } from '@/theme';

export default function ReservasSedes() {
  const [sedeId, setSedeId] = useState<string | null>(null);
  const [day, setDay] = useState<'hoy' | 'manana' | 'todas'>('hoy');
  const sedes = useQuery({ queryKey: ['host-sedes'], queryFn: () => api<{ sedes: HostSede[] }>('/host/sedes') });
  const params = new URLSearchParams();
  if (sedeId) params.set('sedeId', sedeId);
  if (day !== 'todas') params.set('date', dateKey(Date.now() + (day === 'manana' ? 86_400_000 : 0)));
  const q = useQuery({ queryKey: ['host-reservations', params.toString()], queryFn: () => api<{ reservations: Reservation[] }>(`/host/reservations?${params}`) });

  return (
    <Screen>
      <TopBar title="Reservas de mis sedes" />
      <ChipRow>
        <Chip label="Todas las sedes" selected={!sedeId} onPress={() => setSedeId(null)} />
        {(sedes.data?.sedes ?? []).map((s) => (
          <Chip key={s.id} label={s.name} selected={sedeId === s.id} onPress={() => setSedeId(s.id)} />
        ))}
      </ChipRow>
      <View style={{ height: S.sm }} />
      <ChipRow>
        <Chip label="Hoy" selected={day === 'hoy'} onPress={() => setDay('hoy')} />
        <Chip label="Mañana" selected={day === 'manana'} onPress={() => setDay('manana')} />
        <Chip label="Recientes" selected={day === 'todas'} onPress={() => setDay('todas')} />
      </ChipRow>
      <Section title={`${q.data?.reservations.length ?? 0} reservas`}>
        {q.isLoading ? (
          <Loading />
        ) : q.data?.reservations.length ? (
          q.data.reservations.map((r) => (
            <Card key={r.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: S.md }}>
                <Txt v="h3">{r.plate}</Txt>
                <Pill label={STATUS_LABELS[r.status] ?? r.status} tone={statusTone(r.status)} />
              </View>
              <Txt v="small">
                {dayLabel(r.startAt)} {hour(r.startAt)} a {hour(r.endAt)}, {r.sede?.name}
              </Txt>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt v="caption">Código {r.code}</Txt>
                <Txt v="smallStrong">{soles(r.amountCents)}</Txt>
              </View>
            </Card>
          ))
        ) : (
          <Empty icon="calendar-outline" title="Sin reservas para este filtro" />
        )}
      </Section>
    </Screen>
  );
}
