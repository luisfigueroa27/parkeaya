import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { img } from '../lib/images';
import { Ionicons } from '@expo/vector-icons';
import { C, R, S } from '../theme';
import type { SedeCard } from '../lib/types';
import { distance } from '../lib/format';
import { AvailabilityTag, PriceTile, availabilityOf } from './brand';
import { Txt } from './ui';

/** Tarjeta de cochera para la lista del inicio. */
export function ParkingCard({ sede, onPress, compact = false }: { sede: SedeCard; onPress: () => void; compact?: boolean }) {
  const av = availabilityOf(sede.availableNow, sede.capacity, sede.isOpenNow);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${sede.name}, desde ${sede.priceFromCents ? sede.priceFromCents / 100 : ''} soles la hora, a ${distance(sede.distanceKm)}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: S.md,
        padding: S.md,
        backgroundColor: C.surface,
        borderRadius: R.card,
        borderWidth: 1,
        borderColor: C.line,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <PriceTile cents={sede.priceFromCents} tone={av === 'lleno' || av === 'cerrado' ? 'muted' : 'anil'} />
      <View style={{ flex: 1, gap: 3, justifyContent: 'center' }}>
        <Txt v="h3" numberOfLines={1}>
          {sede.name}
        </Txt>
        <Txt v="small" numberOfLines={1}>
          {sede.address}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
          <AvailabilityTag free={sede.availableNow} capacity={sede.capacity} open={sede.isOpenNow} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="navigate" size={12} color={C.muted} />
            <Txt v="caption">{distance(sede.distanceKm)}</Txt>
          </View>
          {!compact ? (
            <Txt v="caption" numberOfLines={1}>
              {sede.todayHours}
            </Txt>
          ) : null}
        </View>
      </View>
      {sede.coverUrl && !compact ? (
        <Image {...img(sede.coverUrl)} style={{ width: 58, height: 64, borderRadius: R.tile }} contentFit="cover" transition={150} />
      ) : null}
    </Pressable>
  );
}
