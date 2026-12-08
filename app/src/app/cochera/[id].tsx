import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { img } from '../../lib/images';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/lib/api';
import { useUser } from '@/lib/auth';
import { useLiveAvailability } from '@/lib/hooks';
import { FEATURE_LABELS, METHOD_LABELS, soles } from '@/lib/format';
import type { SedeDetail } from '@/lib/types';
import { Button, Card, Chip, ChipRow, ErrorState, IconButton, KV, Loading, Pill, Section, StickyFooter, Txt } from '@/components/ui';
import { AvailabilityTag, PriceTile, StallPattern, VehicleIcon } from '@/components/brand';
import { C, R, S } from '@/theme';

export default function CocheraDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useUser();
  const { width } = useWindowDimensions();
  const [photo, setPhoto] = useState(0);
  const q = useQuery({ queryKey: ['sede', id], queryFn: () => api<{ sede: SedeDetail }>(`/sedes/${id}`) });
  const live = useLiveAvailability(id, () => q.refetch());

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <SafeAreaView style={{ flex: 1 }}><ErrorState error={q.error} onRetry={() => q.refetch()} /></SafeAreaView>;
  const s = q.data.sede;
  const heroW = Math.min(width, 720);

  const directions = () => {
    const url = Platform.select({
      ios: `http://maps.apple.com/?daddr=${s.lat},${s.lng}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`,
    });
    Linking.openURL(url);
  };

  const reserve = () => {
    if (!user) return router.push({ pathname: '/login', params: { next: `/reservar/${s.id}` } });
    router.push(`/reservar/${s.id}`);
  };

  const canReserve = !user || user.role === 'conductor';

  return (
    <View style={{ flex: 1, backgroundColor: C.piedra }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <View>
          {s.photos.length ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / heroW))}
            >
              {s.photos.map((p) => (
                <Image key={p.id} {...img(p.url)} style={{ width: heroW, height: 250 }} contentFit="cover" />
              ))}
            </ScrollView>
          ) : (
            <StallPattern height={220} label="El anfitrión aún no subió fotos" />
          )}
          <SafeAreaView edges={['top']} style={{ position: 'absolute', left: S.lg, right: S.lg, flexDirection: 'row', justifyContent: 'space-between' }}>
            <IconButton icon="chevron-back" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          </SafeAreaView>
          {s.photos.length > 1 ? (
            <View style={{ position: 'absolute', bottom: 14, alignSelf: 'center', flexDirection: 'row', gap: 6 }}>
              {s.photos.map((p, i) => (
                <View key={p.id} style={{ width: i === photo ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === photo ? '#fff' : 'rgba(255,255,255,0.5)' }} />
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: S.xl, marginTop: -36 }}>
          <Card style={{ gap: S.md }}>
            <View style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt v="h1">{s.name}</Txt>
                <Txt v="small">{s.address}</Txt>
              </View>
              <PriceTile cents={s.priceFromCents} size="md" />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.lg, alignItems: 'center' }}>
              <AvailabilityTag free={s.availableNow} capacity={s.capacity} open={s.isOpenNow} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="time-outline" size={14} color={C.muted} />
                <Txt v="small">{s.todayHours}</Txt>
              </View>
              {live ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.libre }} />
                  <Txt v="caption">Disponibilidad en tiempo real</Txt>
                </View>
              ) : null}
            </View>
            {s.status !== 'aprobada' ? <Pill tone="warn" label="Sede en revisión: aún no es visible para conductores" /> : null}
          </Card>

          <Section title="Tarifas y espacios">
            <Card padded={false}>
              {s.tipos.map((t, i) => (
                <View key={t.vehicleTypeId} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.lg, borderBottomWidth: i === s.tipos.length - 1 ? 0 : 1, borderColor: C.line }}>
                  <View style={{ width: 40, height: 40, borderRadius: R.tile, backgroundColor: C.anilSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <VehicleIcon name={t.icon} size={20} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt v="bodyStrong">{t.name}</Txt>
                    <AvailabilityTag free={t.availableNow} capacity={t.capacity} open={s.isOpenNow} />
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Txt v="h3">{soles(t.priceHourCents, true)} /h</Txt>
                    {s.modes !== 'hora' ? <Txt v="caption">{soles(t.priceDayCents, true)} por día</Txt> : null}
                  </View>
                </View>
              ))}
            </Card>
            <Txt v="caption">
              Si sales tarde, la cochera puede cobrar {s.tipos.map((t) => `${soles(t.lateFeeHourCents, true)}/h (${t.name.toLowerCase()})`).join(', ')} por cada hora iniciada, con 10 minutos de tolerancia.
            </Txt>
          </Section>

          {s.description ? (
            <Section title="Sobre la cochera">
              <Txt v="body" color={C.muted}>
                {s.description}
              </Txt>
            </Section>
          ) : null}

          <Section title="Horario">
            <Card>
              {s.scheduleSummary.map((r, i) => (
                <KV key={r.day} k={r.day} v={r.hours} last={i === s.scheduleSummary.length - 1} />
              ))}
            </Card>
            {s.allowsOvernight ? <Pill tone="ok" icon="moon" label="Puedes dejar tu vehículo de noche" /> : null}
          </Section>

          {s.features.length ? (
            <Section title="Características">
              <ChipRow scroll={false}>
                {s.features.map((f) => (
                  <Chip key={f} label={FEATURE_LABELS[f] ?? f} />
                ))}
              </ChipRow>
            </Section>
          ) : null}

          <Section title="Pagos en la cochera">
            <Txt v="small">Las reservas se pagan en la app. Si llegas sin reserva, aquí aceptan:</Txt>
            <ChipRow scroll={false}>
              {s.onsiteMethods.map((m) => (
                <Chip key={m} label={METHOD_LABELS[m] ?? m} />
              ))}
            </ChipRow>
          </Section>

          <Pressable onPress={directions} style={{ marginTop: S.xl, flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.lg, backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line }}>
            <Ionicons name="navigate-circle" size={28} color={C.anil} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyStrong">Cómo llegar</Txt>
              <Txt v="caption">Abre la ruta en tu app de mapas</Txt>
            </View>
            <Ionicons name="open-outline" size={18} color={C.faint} />
          </Pressable>
        </View>
      </ScrollView>

      {canReserve ? (
        <StickyFooter>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.lg }}>
            <View>
              <Txt v="caption">Desde</Txt>
              <Txt v="h2">{soles(s.priceFromCents, true)}/h</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Button title={s.availableNow > 0 ? 'Reservar' : 'Reservar para otra hora'} icon="calendar" onPress={reserve} />
            </View>
          </View>
        </StickyFooter>
      ) : null}
    </View>
  );
}
