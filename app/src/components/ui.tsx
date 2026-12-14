import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { C, F, R, S, T } from '../theme';

export type IconName = keyof typeof Ionicons.glyphMap;

// ───────────── Texto ─────────────

type Variant = keyof typeof T;

export function Txt({ v = 'body', style, color, center, ...rest }: TextProps & { v?: Variant; color?: string; center?: boolean }) {
  return <Text {...rest} style={[T[v] as TextStyle, color ? { color } : null, center ? { textAlign: 'center' } : null, style]} />;
}

// ───────────── Pantalla ─────────────

/**
 * Mantiene visibles los campos cuando se abre el teclado. Desde Android 15 las apps se dibujan de borde
 * a borde y la ventana ya no se encoge con el teclado, así que el espacio se reserva aquí (Android e iOS).
 */
export function KeyboardSafe({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (Platform.OS === 'web') return <View style={[{ flex: 1 }, style]}>{children}</View>;
  return (
    <KeyboardAvoidingView behavior="padding" style={[{ flex: 1 }, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  padded = true,
  bg = C.piedra,
  footer,
  refreshControl,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  padded?: boolean;
  bg?: string;
  footer?: ReactNode;
  refreshControl?: React.ReactElement<any>;
}) {
  const inner = padded ? { paddingHorizontal: S.xl, paddingBottom: S.xxl } : null;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: bg }}>
      <KeyboardSafe>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[inner, { flexGrow: 1 }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, inner]}>{children}</View>
        )}
        {footer}
      </KeyboardSafe>
    </SafeAreaView>
  );
}

export function TopBar({ title, right, onBack, subtitle }: { title?: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.md, minHeight: 56 }}>
      <IconButton icon="chevron-back" label="Volver" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <View style={{ flex: 1 }}>
        {title ? (
          <Txt v="h3" numberOfLines={1}>
            {title}
          </Txt>
        ) : null}
        {subtitle ? (
          <Txt v="caption" numberOfLines={1}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
}

// ───────────── Botones ─────────────

type BtnVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' | 'soft';

const BTN: Record<BtnVariant, { bg: string; fg: string; border?: string; pressed: string }> = {
  primary: { bg: C.carmin, fg: '#fff', pressed: C.carminPressed },
  dark: { bg: C.anil, fg: '#fff', pressed: C.anilDeep },
  outline: { bg: C.surface, fg: C.ink, border: C.line, pressed: C.piedra },
  ghost: { bg: 'transparent', fg: C.anil, pressed: C.anilSoft },
  danger: { bg: C.surface, fg: C.danger, border: '#F3C7C3', pressed: C.dangerSoft },
  soft: { bg: C.anilSoft, fg: C.anil, pressed: '#D9DCF0' },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  size = 'lg',
  style,
  full = true,
}: {
  title: string;
  onPress?: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'lg' | 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
  full?: boolean;
}) {
  const v = BTN[variant];
  const h = size === 'lg' ? 54 : size === 'md' ? 46 : 36;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          height: h,
          borderRadius: size === 'sm' ? 10 : R.control,
          backgroundColor: pressed ? v.pressed : v.bg,
          borderWidth: v.border ? 1.5 : 0,
          borderColor: v.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingHorizontal: size === 'sm' ? 12 : 18,
          opacity: disabled ? 0.45 : 1,
          alignSelf: full ? 'stretch' : 'flex-start',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={v.fg} /> : null}
          <Text style={{ color: v.fg, fontFamily: F.bodyBold, fontSize: size === 'sm' ? 13 : 16 }}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, tone = 'light', badge, size = 42 }: { icon: IconName; onPress?: () => void; label: string; tone?: 'light' | 'dark' | 'clear'; badge?: number; size?: number }) {
  const bg = tone === 'dark' ? C.anil : tone === 'clear' ? 'transparent' : C.surface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: tone === 'light' ? 1 : 0,
        borderColor: C.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={20} color={tone === 'dark' ? '#fff' : C.ink} />
      {badge ? (
        <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.carmin, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: C.piedra }}>
          <Text style={{ color: '#fff', fontSize: 10, fontFamily: F.bodyBold }}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function LinkText({ title, onPress, color = C.anil }: { title: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      {({ pressed }) => <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color, opacity: pressed ? 0.6 : 1, textDecorationLine: 'underline' }}>{title}</Text>}
    </Pressable>
  );
}

// ───────────── Campos ─────────────

export function Field({ label, error, hint, icon, right, style, ...rest }: TextInputProps & { label?: string; error?: string | null; hint?: string; icon?: IconName; right?: ReactNode }) {
  return (
    <View style={{ gap: 6, marginBottom: S.md }}>
      {label ? <Txt v="smallStrong">{label}</Txt> : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: C.surface,
          borderRadius: R.control,
          borderWidth: 1.5,
          borderColor: error ? C.danger : C.line,
          paddingHorizontal: 14,
          minHeight: 50,
          gap: 10,
        }}
      >
        {icon ? <Ionicons name={icon} size={18} color={C.faint} /> : null}
        <TextInput
          placeholderTextColor={C.faint}
          style={[
            { flex: 1, fontFamily: F.bodyMedium, fontSize: 16, color: C.ink, paddingVertical: 12 },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            style,
          ]}
          {...rest}
        />
        {right}
      </View>
      {error ? (
        <Txt v="caption" color={C.danger}>
          {error}
        </Txt>
      ) : hint ? (
        <Txt v="caption">{hint}</Txt>
      ) : null}
    </View>
  );
}

// ───────────── Selección ─────────────

export function Chip({ label, selected, onPress, icon, disabled }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 36,
        paddingHorizontal: 14,
        borderRadius: R.pill,
        backgroundColor: selected ? C.anil : C.surface,
        borderWidth: 1,
        borderColor: selected ? C.anil : C.line,
        opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={15} color={selected ? '#fff' : C.muted} /> : null}
      <Text style={{ fontFamily: F.bodySemi, fontSize: 13.5, color: selected ? '#fff' : C.ink }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingRight: S.xl }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** Interruptor grande de dos o tres opciones (Lista / Mapa, Próximas / Historial). */
export function Segmented<K extends string>({ value, onChange, options }: { value: K; onChange: (k: K) => void; options: { key: K; label: string; icon?: IconName }[] }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.anilSoft, borderRadius: R.control, padding: 4, gap: 4 }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              height: 40,
              borderRadius: 11,
              backgroundColor: on ? C.anil : 'transparent',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            {o.icon ? <Ionicons name={o.icon} size={17} color={on ? '#fff' : C.anil} /> : null}
            <Text style={{ fontFamily: F.bodyBold, fontSize: 14, color: on ? '#fff' : C.anil }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.sm }}>
      <View style={{ flex: 1 }}>
        <Txt v="bodyStrong">{label}</Txt>
        {hint ? <Txt v="caption">{hint}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.anil, false: C.line }} thumbColor="#fff" />
    </View>
  );
}

export function Stepper({ value, onChange, min = 1, max = 12, suffix }: { value: number; onChange: (n: number) => void; min?: number; max?: number; suffix?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
      <IconButton icon="remove" label="Menos" onPress={() => onChange(Math.max(min, value - 1))} />
      <Txt v="h2" style={{ minWidth: 70, textAlign: 'center' }}>
        {value}
        {suffix ? ` ${suffix}` : ''}
      </Txt>
      <IconButton icon="add" label="Más" onPress={() => onChange(Math.min(max, value + 1))} />
    </View>
  );
}

// ───────────── Contenedores ─────────────

export function Card({ children, style, onPress, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: PressableProps['onPress']; padded?: boolean }) {
  const base: ViewStyle = { backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: padded ? S.lg : 0 };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}>
      {children}
    </Pressable>
  );
}

export function Section({ title, children, action, style }: { title: string; children: ReactNode; action?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: S.xl, gap: S.md }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="h3">{title}</Txt>
        {action}
      </View>
      {children}
    </View>
  );
}

export function KV({ k, v, strong, last }: { k: string; v: ReactNode; strong?: boolean; last?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: S.lg, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderColor: C.line }}>
      <Txt v="small">{k}</Txt>
      {typeof v === 'string' || typeof v === 'number' ? (
        <Txt v={strong ? 'h3' : 'smallStrong'} style={{ textAlign: 'right', flexShrink: 1 }}>
          {v}
        </Txt>
      ) : (
        v
      )}
    </View>
  );
}

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'brand' | 'dark'; icon?: IconName }) {
  const map = {
    neutral: [C.piedra, C.muted],
    ok: [C.libreSoft, C.libre],
    warn: [C.retamaSoft, '#8A5B00'],
    bad: [C.dangerSoft, C.danger],
    brand: [C.carminSoft, C.carmin],
    dark: [C.anil, '#fff'],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill }}>
      {icon ? <Ionicons name={icon} size={13} color={fg} /> : null}
      <Text style={{ color: fg, fontFamily: F.bodyBold, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function Banner({ tone = 'info', title, text, icon, action }: { tone?: 'info' | 'ok' | 'warn' | 'bad'; title: string; text?: string; icon?: IconName; action?: ReactNode }) {
  const map = {
    info: [C.anilSoft, C.anil, 'information-circle'],
    ok: [C.libreSoft, C.libre, 'checkmark-circle'],
    warn: [C.retamaSoft, '#8A5B00', 'alert-circle'],
    bad: [C.dangerSoft, C.danger, 'close-circle'],
  } as const;
  const [bg, fg, ic] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.card, padding: S.lg, flexDirection: 'row', gap: S.md }}>
      <Ionicons name={(icon ?? ic) as IconName} size={22} color={fg} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt v="bodyStrong" color={fg}>
          {title}
        </Txt>
        {text ? <Txt v="small" color={C.ink}>{text}</Txt> : null}
        {action}
      </View>
    </View>
  );
}

export function Empty({ icon = 'car-outline', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: S.xl, gap: S.md }}>
      <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: C.anilSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={30} color={C.anil} />
      </View>
      <Txt v="h3" center>
        {title}
      </Txt>
      {text ? (
        <Txt v="small" center style={{ maxWidth: 300 }}>
          {text}
        </Txt>
      ) : null}
      {action}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 }}>
      <ActivityIndicator color={C.anil} size="large" />
      {label ? <Txt v="small">{label}</Txt> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Empty
      icon="cloud-offline-outline"
      title="No pudimos cargar esta información"
      text={error instanceof Error ? error.message : undefined}
      action={onRetry ? <Button title="Reintentar" variant="outline" onPress={onRetry} full={false} /> : undefined}
    />
  );
}

export function StickyFooter({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.line }}>
      <View style={{ paddingHorizontal: S.xl, paddingTop: S.md, paddingBottom: S.md, gap: S.sm }}>{children}</View>
    </SafeAreaView>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: C.line, marginVertical: S.md }, style]} />;
}

export function MenuItem({ icon, label, hint, onPress, danger, last }: { icon: IconName; label: string; hint?: string; onPress: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: 14, paddingHorizontal: S.lg, backgroundColor: pressed ? C.piedra : C.surface, borderBottomWidth: last ? 0 : 1, borderColor: C.line })}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: danger ? C.dangerSoft : C.anilSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={danger ? C.danger : C.anil} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt v="bodyStrong" color={danger ? C.danger : C.ink}>
          {label}
        </Txt>
        {hint ? <Txt v="caption">{hint}</Txt> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.faint} />
    </Pressable>
  );
}
