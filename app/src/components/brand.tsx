import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { C, F } from '../theme';
import { priceNumber } from '../lib/format';

/** Marca: loseta "P." con el punto de retama + nombre. */
export function Logo({ size = 30, light = false, wordmark = true }: { size?: number; light?: boolean; wordmark?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLabel="ParkeaYa">
      <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: light ? '#fff' : C.anil, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: F.displayHeavy, fontSize: size * 0.62, lineHeight: size * 0.7, color: light ? C.anil : '#fff' }}>P</Text>
          <View style={{ width: size * 0.15, height: size * 0.15, borderRadius: size, backgroundColor: C.retama, marginBottom: size * 0.09, marginLeft: 1 }} />
        </View>
      </View>
      {wordmark ? <Text style={{ fontFamily: F.displayHeavy, fontSize: size * 0.72, color: light ? '#fff' : C.anil, letterSpacing: -0.6 }}>ParkeaYa</Text> : null}
    </View>
  );
}

export type Availability = 'libre' | 'pocos' | 'lleno' | 'cerrado';

export function availabilityOf(free: number, capacity: number, open = true): Availability {
  if (!open) return 'cerrado';
  if (free <= 0) return 'lleno';
  if (free <= Math.max(2, Math.ceil(capacity * 0.2))) return 'pocos';
  return 'libre';
}

const AV_COLOR: Record<Availability, string> = { libre: C.libre, pocos: C.retama, lleno: C.lleno, cerrado: C.lleno };

export function AvailabilityTag({ free, capacity, open = true }: { free: number; capacity: number; open?: boolean }) {
  const a = availabilityOf(free, capacity, open);
  const label = a === 'cerrado' ? 'Cerrado ahora' : a === 'lleno' ? 'Lleno' : a === 'pocos' ? `Quedan ${free}` : `${free} libres`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: AV_COLOR[a] }} />
      <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: a === 'lleno' || a === 'cerrado' ? C.muted : C.ink }}>{label}</Text>
    </View>
  );
}

/**
 * Loseta de precio con forma de señal de estacionamiento: el elemento distintivo de la app.
 * Se repite en la lista, el detalle y los pines del mapa.
 */
export function PriceTile({
  cents,
  unit = '/h',
  size = 'md',
  tone = 'anil',
  style,
}: {
  cents: number | null;
  unit?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'anil' | 'carmin' | 'muted';
  style?: StyleProp<ViewStyle>;
}) {
  const dim = size === 'sm' ? 48 : size === 'md' ? 64 : 82;
  const bg = tone === 'carmin' ? C.carmin : tone === 'muted' ? C.lleno : C.anil;
  const num = priceNumber(cents);
  const long = num.length > 3;
  return (
    <View style={[{ width: dim, height: dim, borderRadius: dim * 0.22, backgroundColor: bg, padding: 3 }, style]}>
      <View style={{ flex: 1, borderRadius: dim * 0.18, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: F.bodyBold, fontSize: dim * 0.16, color: 'rgba(255,255,255,0.8)', marginBottom: -2 }}>S/</Text>
        <Text style={{ fontFamily: F.displayHeavy, fontSize: dim * (long ? 0.28 : 0.38), lineHeight: dim * (long ? 0.34 : 0.44), color: '#fff', letterSpacing: -0.5 }}>{num}</Text>
        <Text style={{ fontFamily: F.bodySemi, fontSize: dim * 0.14, color: 'rgba(255,255,255,0.8)', marginTop: -1 }}>{unit}</Text>
      </View>
    </View>
  );
}

/** Portada de respaldo: líneas de cajones de estacionamiento sobre añil. */
export function StallPattern({ height = 200, label }: { height?: number; label?: string }) {
  return (
    <View style={{ height, backgroundColor: C.anil, overflow: 'hidden', justifyContent: 'flex-end' }}>
      <Svg width="100%" height="100%" style={{ position: 'absolute' }}>
        <Defs>
          <Pattern id="stalls" width="46" height="120" patternUnits="userSpaceOnUse" patternTransform="skewX(-18)">
            <Line x1="0" y1="0" x2="0" y2="84" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="3" />
            <Line x1="0" y1="84" x2="46" y2="84" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="2" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#stalls)" />
      </Svg>
      {label ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 16 }}>
          <Ionicons name="image-outline" size={14} color="rgba(255,255,255,0.7)" />
          <Text style={{ fontFamily: F.bodyMedium, fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>{label}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function VehicleIcon({ name, size = 18, color = C.anil }: { name: string; size?: number; color?: string }) {
  const map: Record<string, keyof typeof Ionicons.glyphMap> = { car: 'car-sport', bicycle: 'bicycle', bus: 'bus' };
  return <Ionicons name={map[name] ?? 'car'} size={size} color={color} />;
}
