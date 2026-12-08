import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import type { Reservation } from '@/lib/types';
import { Button, Empty, ErrorState, Loading, Segmented, Txt } from '@/components/ui';
import { ReservationRow } from '@/components/ReservationRow';
import { C, S } from '@/theme';

type Scope = 'proximas' | 'historial';

export default function MisReservas() {
  const user = useUser();
  const [scope, setScope] = useState<Scope>('proximas');
  const q = useQuery({
    queryKey: ['reservations', scope],
    queryFn: () => api<{ reservations: Reservation[] }>(`/reservations?scope=${scope}`),
    enabled: user?.role === 'conductor',
  });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.piedra }}>
      <FlatList
        data={q.data?.reservations ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: S.xl, paddingBottom: S.xxl, gap: S.sm }}
        ListHeaderComponent={
          <View style={{ gap: S.lg, paddingTop: S.lg, paddingBottom: S.sm }}>
            <Txt v="hero">Mis reservas</Txt>
            <Segmented<Scope>
              value={scope}
              onChange={setScope}
              options={[
                { key: 'proximas', label: 'Próximas' },
                { key: 'historial', label: 'Historial' },
              ]}
            />
          </View>
        }
        renderItem={({ item }) => <ReservationRow r={item} onPress={() => router.push(`/reserva/${item.id}`)} />}
        ListEmptyComponent={
          q.isLoading ? (
            <Loading />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : (
            <Empty
              icon="receipt-outline"
              title={scope === 'proximas' ? 'No tienes reservas próximas' : 'Aún no hay reservas en tu historial'}
              text="Busca una cochera en el inicio y reserva en menos de un minuto."
              action={<Button title="Buscar cochera" icon="search" full={false} onPress={() => router.navigate('/')} />}
            />
          )
        }
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.anil} />}
      />
    </SafeAreaView>
  );
}
