import { RefreshControl, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { img } from '../../lib/images';
import { api, errorMessage } from '@/lib/api';
import { SEDE_STATUS, type HostSede } from '@/lib/host';
import { soles } from '@/lib/format';
import { Button, Card, Empty, ErrorState, Loading, Pill, Screen, Txt } from '@/components/ui';
import { StallPattern } from '@/components/brand';
import { toast } from '@/components/Dialog';
import { C, R, S } from '@/theme';

export default function MisSedes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['host-sedes'], queryFn: () => api<{ sedes: HostSede[] }>('/host/sedes') });
  const publish = useMutation({
    mutationFn: (s: HostSede) => api(`/host/sedes/${s.id}/published`, { method: 'PATCH', body: { published: !s.published } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['host-sedes'] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const list = q.data?.sedes ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.anil} />}>
      <View style={{ paddingTop: S.lg, gap: S.lg }}>
        <Txt v="hero">Mis sedes</Txt>
        <Button title="Publicar una sede" icon="add" onPress={() => router.push('/anfitrion/sede/nueva')} />
      </View>
      <View style={{ gap: S.md, marginTop: S.xl }}>
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : list.length ? (
          list.map((s) => {
            const st = SEDE_STATUS[s.status];
            const capacity = s.tipos.filter((t) => t.accepted).reduce((n, t) => n + t.capacityGeneral, 0) + s.spacesCount;
            const from = Math.min(...s.tipos.filter((t) => t.accepted).map((t) => t.priceHourCents));
            return (
              <Card key={s.id} padded={false} onPress={() => router.push(`/anfitrion/sede/${s.id}`)} style={{ overflow: 'hidden' }}>
                {s.coverUrl ? <Image {...img(s.coverUrl)} style={{ height: 120 }} contentFit="cover" /> : <StallPattern height={70} />}
                <View style={{ padding: S.lg, gap: S.sm }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: S.md }}>
                    <Txt v="h3" style={{ flex: 1 }} numberOfLines={1}>
                      {s.name}
                    </Txt>
                    <Pill label={st.label} tone={st.tone} />
                  </View>
                  <Txt v="small" numberOfLines={1}>
                    {s.address}
                  </Txt>
                  <Txt v="caption">
                    {capacity} espacios, desde {soles(Number.isFinite(from) ? from : 0, true)}/h, {s.photos.length} foto{s.photos.length === 1 ? '' : 's'}
                  </Txt>
                  {s.status === 'rechazada' && s.rejectionReason ? (
                    <View style={{ backgroundColor: C.dangerSoft, borderRadius: R.tile, padding: S.md }}>
                      <Txt v="small" color={C.danger}>
                        Motivo: {s.rejectionReason}
                      </Txt>
                    </View>
                  ) : null}
                  {s.status === 'pendiente' && !s.photos.length ? <Txt v="caption" color={C.carmin}>Sube al menos una foto para que revisemos tu sede.</Txt> : null}
                  {s.status === 'aprobada' ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: S.xs }}>
                      <Txt v="smallStrong">{s.published ? 'Visible para conductores' : 'Oculta en las búsquedas'}</Txt>
                      <Switch value={s.published} onValueChange={() => publish.mutate(s)} trackColor={{ true: C.anil, false: C.line }} thumbColor="#fff" />
                    </View>
                  ) : null}
                </View>
              </Card>
            );
          })
        ) : (
          <Empty icon="business-outline" title="Publica tu primera cochera" text="Registra la ubicación, tarifas y fotos. La revisamos y la publicamos para los conductores de Huamanga." />
        )}
      </View>
    </Screen>
  );
}
