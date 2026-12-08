import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUser } from '@/lib/auth';
import type { Role } from '@/lib/types';
import { C, F } from '@/theme';

type TabKey = 'index' | 'reservas' | 'asistente' | 'sedes' | 'operacion' | 'finanzas' | 'aprobaciones' | 'liquidaciones' | 'perfil';

// Pestañas visibles según el rol. El inicio (cocheras en lista y mapa) siempre es la primera.
const VISIBLE: Record<Role | 'invitado', TabKey[]> = {
  invitado: ['index', 'asistente', 'perfil'],
  conductor: ['index', 'reservas', 'asistente', 'perfil'],
  anfitrion: ['index', 'sedes', 'operacion', 'finanzas', 'perfil'],
  operador: ['index', 'operacion', 'perfil'],
  admin: ['index', 'aprobaciones', 'liquidaciones', 'perfil'],
};

const TABS: { key: TabKey; title: string; icon: keyof typeof Ionicons.glyphMap; iconOn: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'index', title: 'Inicio', icon: 'map-outline', iconOn: 'map' },
  { key: 'reservas', title: 'Reservas', icon: 'receipt-outline', iconOn: 'receipt' },
  { key: 'asistente', title: 'Asistente', icon: 'chatbubbles-outline', iconOn: 'chatbubbles' },
  { key: 'sedes', title: 'Mis sedes', icon: 'business-outline', iconOn: 'business' },
  { key: 'operacion', title: 'Operación', icon: 'swap-vertical-outline', iconOn: 'swap-vertical' },
  { key: 'finanzas', title: 'Finanzas', icon: 'wallet-outline', iconOn: 'wallet' },
  { key: 'aprobaciones', title: 'Aprobar', icon: 'shield-checkmark-outline', iconOn: 'shield-checkmark' },
  { key: 'liquidaciones', title: 'Pagos', icon: 'cash-outline', iconOn: 'cash' },
  { key: 'perfil', title: 'Perfil', icon: 'person-circle-outline', iconOn: 'person-circle' },
];

export default function TabsLayout() {
  const user = useUser();
  const visible = new Set(VISIBLE[user?.role ?? 'invitado']);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.anil,
        tabBarInactiveTintColor: C.faint,
        tabBarLabelStyle: { fontFamily: F.bodySemi, fontSize: 11 },
        tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.line, height: 64, paddingTop: 6 },
        sceneStyle: { backgroundColor: C.piedra },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.key}
          name={t.key}
          options={{
            title: t.title,
            href: visible.has(t.key) ? undefined : null,
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? t.iconOn : t.icon} size={23} color={color as string} />,
          }}
        />
      ))}
    </Tabs>
  );
}
