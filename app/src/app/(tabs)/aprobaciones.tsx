import { useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { img } from '../../lib/images';
import { api } from '@/lib/api';
import { soles, timeAgo } from '@/lib/format';
import { Card, Empty, Loading, Screen, Section, Segmented, Txt } from '@/components/ui';
import { StallPattern } from '@/components/brand';
import { C, R, S } from '@/theme';

interface AdminSede {
  id: string;
  name: string;
  address: string;
  status: string;
  rejectionReason: string | null;
  coverUrl: string | null;
  host: { name: string; phone: string | null; email: string };
  updatedAt: number;
}

type St = 'pendiente' | 'aprobada' | 'rechazada';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: S.lg }}>
      <Txt v="caption">{label}</Txt>
      <Txt v="h2">{value}</Txt>
    </View>
  );
}

export default function Aprobaciones() {
  const [status, setStatus] = useState<St>('pendiente');
  const summary = useQuery({ queryKey: ['admin-summary'], queryFn: () => api<{ summary: Record<string, number> }>('/admin/summary') });
  const q = useQuery({ queryKey: ['admin-sedes', status], queryFn: () => api<{ sedes: AdminSede[] }>(`/admin/sedes?status=${status}`) });
  const s = summary.data?.summary;

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); summary.refetch(); }} tintColor={C.anil} />}>
      <View style={{ paddingTop: S.lg }}>
        <Txt v="hero">Panel de ParkeaYa</Txt>
      </View>
      {s ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginTop: S.lg }}>
          <Stat label="Ingreso de la plataforma" value={soles(s.ingreso_plataforma ?? 0)} />
          <Stat label="Cobrado con Culqi" value={soles(s.cobrado ?? 0)} />
          <Stat label="Reservas activas" value={String(s.reservas_activas ?? 0)} />
          <Stat label="Sedes aprobadas" value={String(s.sedes_aprobadas ?? 0)} />
          <Stat label="Conductores" value={String(s.conductores ?? 0)} />
          <Stat label="Anfitriones" value={String(s.anfitriones ?? 0)} />
        </View>
      ) : null}
      <Section title="Sedes">
        <Segmented<St>
          value={status}
          onChange={setStatus}
          options={[
            { key: 'pendiente', label: `Pendientes${s?.sedes_pendientes ? ` (${s.sedes_pendientes})` : ''}` },
            { key: 'aprobada', label: 'Aprobadas' },
            { key: 'rechazada', label: 'Rechazadas' },
          ]}
        />
        {q.isLoading ? (
          <Loading />
        ) : q.data?.sedes.length ? (
          q.data.sedes.map((x) => (
            <Card key={x.id} padded={false} onPress={() => router.push(`/admin/sede/${x.id}`)} style={{ flexDirection: 'row', overflow: 'hidden' }}>
              {x.coverUrl ? <Image {...img(x.coverUrl)} style={{ width: 86 }} contentFit="cover" /> : <View style={{ width: 86 }}><StallPattern height={110} /></View>}
              <View style={{ flex: 1, padding: S.lg, gap: 3 }}>
                <Txt v="h3" numberOfLines={1}>
                  {x.name}
                </Txt>
                <Txt v="small" numberOfLines={1}>
                  {x.address}
                </Txt>
                <Txt v="caption">
                  {x.host.name}, actualizada {timeAgo(x.updatedAt)}
                </Txt>
              </View>
            </Card>
          ))
        ) : (
          <Empty icon="shield-checkmark-outline" title={status === 'pendiente' ? 'No hay sedes por revisar' : 'Sin sedes en este estado'} />
        )}
      </Section>
    </Screen>
  );
}
