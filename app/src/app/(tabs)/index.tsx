import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { HUAMANGA, useDebounced, useUserLocation, useVehicleTypes } from '@/lib/hooks';
import { priceNumber } from '@/lib/format';
import type { SedeCard } from '@/lib/types';
import { Chip, ChipRow, Empty, ErrorState, Field, IconButton, Loading, Segmented, Txt } from '@/components/ui';
import { Logo, availabilityOf } from '@/components/brand';
import { ParkingCard } from '@/components/ParkingCard';
import { LeafletMap, type LeafletMapHandle } from '@/components/map/LeafletMap';
import { C, F, R, S } from '@/theme';

type View_ = 'lista' | 'mapa';

export default function Inicio() {
  const user = useUser();
  const loc = useUserLocation();
  const types = useVehicleTypes();
  const [view, setView] = useState<View_>('lista');
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const [type, setType] = useState<string | null>(null);
  const [sort, setSort] = useState<'distancia' | 'precio'>('distancia');
  const [onlyFree, setOnlyFree] = useState(false);
  const [area, setArea] = useState<{ lat: number; lng: number } | null>(null);
  const [movedTo, setMovedTo] = useState<{ lat: number; lng: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const map = useRef<LeafletMapHandle>(null);

  const center = area ?? loc.coords ?? HUAMANGA;
  const params = useMemo(() => {
    const p = new URLSearchParams({ lat: center.lat.toFixed(5), lng: center.lng.toFixed(5), radius: '6', sort });
    if (dq) p.set('q', dq);
    if (type) p.set('type', type);
    if (onlyFree) p.set('available', '1');
    return p.toString();
  }, [center.lat, center.lng, sort, dq, type, onlyFree]);

  const sedes = useQuery({
    queryKey: ['sedes', params],
    queryFn: () => api<{ count: number; sedes: SedeCard[] }>(`/sedes?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ unreadNotifications: number }>('/me'),
    enabled: !!user,
    refetchInterval: 60_000,
  });

  const list = sedes.data?.sedes ?? [];
  const free = list.filter((s) => s.availableNow > 0 && s.isOpenNow).length;

  // Sincroniza el mapa con los resultados
  const fitted = useRef(false);
  useEffect(() => {
    if (view !== 'mapa' || !sedes.data) return;
    map.current?.send({
      type: 'markers',
      markers: list.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: priceNumber(s.priceFromCents), status: availabilityOf(s.availableNow, s.capacity, s.isOpenNow) })),
      selectedId: selected,
      fit: !fitted.current && !area,
    });
    fitted.current = true;
  }, [view, sedes.data, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (view === 'mapa' && loc.coords) map.current?.send({ type: 'user', ...loc.coords });
  }, [view, loc.coords]);

  useEffect(() => {
    if (view === 'lista') {
      fitted.current = false;
      setSelected(null);
      setMovedTo(null);
    }
  }, [view]);

  const selectedSede = list.find((s) => s.id === selected) ?? null;
  const open = (id: string) => router.push(`/cochera/${id}`);
  const typeOptions = types.data?.vehicleTypes ?? [];

  const header = (
    <View style={{ paddingHorizontal: S.xl, gap: S.md, paddingBottom: S.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: S.sm }}>
        <Logo size={30} />
        {user ? (
          <IconButton icon="notifications-outline" label="Notificaciones" badge={me.data?.unreadNotifications} onPress={() => router.push('/notificaciones')} />
        ) : (
          <Pressable onPress={() => router.push('/login')} hitSlop={8} accessibilityRole="button">
            <Text style={{ fontFamily: F.bodyBold, color: C.anil, fontSize: 15 }}>Ingresar</Text>
          </Pressable>
        )}
      </View>
      <View style={{ gap: 2 }}>
        <Txt v="hero">¿Dónde parqueas hoy?</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={area ? 'scan-outline' : loc.coords ? 'locate' : 'location-outline'} size={14} color={C.muted} />
          <Txt v="small">
            {area ? 'En la zona que elegiste del mapa' : loc.coords ? 'Cerca de tu ubicación' : loc.status === 'cargando' ? 'Buscando tu ubicación…' : 'Centro de Huamanga'}
            {sedes.data ? `, ${free} con espacio ahora` : ''}
          </Txt>
          {area ? (
            <Pressable onPress={() => setArea(null)} hitSlop={8}>
              <Text style={{ fontFamily: F.bodySemi, color: C.carmin, fontSize: 13 }}>Volver a mi zona</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <Field
        icon="search"
        placeholder="Buscar por calle, jirón o nombre"
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        right={q ? <IconButton icon="close" label="Borrar búsqueda" tone="clear" size={30} onPress={() => setQ('')} /> : null}
        style={{ fontSize: 15 }}
      />
      <View style={{ marginTop: -S.md }}>
        <Segmented<View_>
          value={view}
          onChange={setView}
          options={[
            { key: 'lista', label: 'Lista', icon: 'list' },
            { key: 'mapa', label: 'Mapa', icon: 'map' },
          ]}
        />
      </View>
      <ChipRow>
        <Chip label="Todos" selected={!type} onPress={() => setType(null)} />
        {typeOptions.map((t) => (
          <Chip key={t.id} label={t.name} selected={type === t.id} onPress={() => setType(type === t.id ? null : t.id)} />
        ))}
        <Chip label="Más baratas" icon="pricetag-outline" selected={sort === 'precio'} onPress={() => setSort(sort === 'precio' ? 'distancia' : 'precio')} />
        <Chip label="Con espacio" icon="checkmark-circle-outline" selected={onlyFree} onPress={() => setOnlyFree(!onlyFree)} />
      </ChipRow>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.piedra }}>
      {view === 'lista' ? (
        <FlatList
          data={list}
          keyExtractor={(s) => s.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: S.xl, paddingBottom: S.sm }}>
              <ParkingCard sede={item} onPress={() => open(item.id)} />
            </View>
          )}
          ListEmptyComponent={
            sedes.isLoading ? (
              <Loading label="Buscando cocheras cercanas" />
            ) : sedes.isError ? (
              <ErrorState error={sedes.error} onRetry={() => sedes.refetch()} />
            ) : (
              <Empty
                icon="search-outline"
                title="No hay cocheras con esos filtros"
                text="Quita algún filtro o busca otra calle de Huamanga."
              />
            )
          }
          refreshControl={<RefreshControl refreshing={sedes.isRefetching} onRefresh={() => void sedes.refetch()} tintColor={C.anil} />}
          contentContainerStyle={{ paddingBottom: S.xxl }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <View style={{ flex: 1 }}>
          {header}
          <View style={{ flex: 1, borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, overflow: 'hidden', borderWidth: 1, borderColor: C.line }}>
            <LeafletMap
              ref={map}
              initial={{ ...center, zoom: 15 }}
              onEvent={(e) => {
                if (e.type === 'markerPress') setSelected(e.id);
                else if (e.type === 'mapPress') setSelected(null);
                else if (e.type === 'moved') setMovedTo({ lat: e.lat, lng: e.lng });
              }}
            />
            {movedTo ? (
              <View style={{ position: 'absolute', top: S.md, alignSelf: 'center' }}>
                <Pressable
                  onPress={() => {
                    setArea(movedTo);
                    setMovedTo(null);
                    setSelected(null);
                  }}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: C.anil, paddingHorizontal: 16, height: 40, borderRadius: R.pill, opacity: pressed ? 0.85 : 1 })}
                >
                  <Ionicons name="refresh" size={16} color="#fff" />
                  <Text style={{ color: '#fff', fontFamily: F.bodyBold, fontSize: 14 }}>Buscar en esta zona</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={{ position: 'absolute', right: S.md, top: S.md }}>
              <IconButton
                icon="locate"
                label="Centrar en mi ubicación"
                onPress={() => {
                  const c = loc.coords ?? HUAMANGA;
                  setArea(null);
                  setMovedTo(null);
                  map.current?.send({ type: 'center', ...c, zoom: 16 });
                }}
              />
            </View>
            {selectedSede ? (
              <View style={{ position: 'absolute', left: S.md, right: S.md, bottom: S.md }}>
                <ParkingCard sede={selectedSede} onPress={() => open(selectedSede.id)} compact />
              </View>
            ) : sedes.data && !list.length ? (
              <View style={{ position: 'absolute', left: S.md, right: S.md, bottom: S.md, backgroundColor: C.surface, borderRadius: R.card, padding: S.lg }}>
                <Txt v="bodyStrong">No hay cocheras en esta zona con esos filtros.</Txt>
              </View>
            ) : null}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}
