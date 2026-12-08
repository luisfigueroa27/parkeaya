import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { STATUS_LABELS, dayLabel, hour, soles, statusTone } from '../lib/format';
import type { Reservation } from '../lib/types';
import { Pill, Txt } from './ui';
import { C, R, S } from '../theme';

export function ReservationRow({ r, onPress }: { r: Reservation; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({ backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: S.lg, gap: S.sm, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: S.md }}>
        <Txt v="h3" numberOfLines={1} style={{ flex: 1 }}>
          {r.sede?.name ?? 'Cochera'}
        </Txt>
        <Pill label={STATUS_LABELS[r.status] ?? r.status} tone={statusTone(r.status)} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="calendar-outline" size={14} color={C.muted} />
        <Txt v="small">
          {dayLabel(r.startAt)} {hour(r.startAt)} a {dayLabel(r.endAt) === dayLabel(r.startAt) ? '' : dayLabel(r.endAt) + ' '}
          {hour(r.endAt)}
        </Txt>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
        <Txt v="smallStrong">{r.code}</Txt>
        <Txt v="small" style={{ flex: 1 }}>
          Placa {r.plate}
        </Txt>
        <Txt v="smallStrong">{soles(r.amountCents)}</Txt>
      </View>
    </Pressable>
  );
}

