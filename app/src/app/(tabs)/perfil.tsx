import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth, useUser } from '@/lib/auth';
import { useConfig } from '@/lib/hooks';
import { ROLE_LABELS, initials, titleCase } from '@/lib/format';
import { Button, Card, MenuItem, Pill, Screen, Section, Txt } from '@/components/ui';
import { Logo } from '@/components/brand';
import { getSavedPushToken } from '@/lib/pushToken';
import { confirmDialog, toast } from '@/components/Dialog';
import { C, F, R, S } from '@/theme';

export default function Perfil() {
  const user = useUser();
  const session = useAuth((s) => s.session);
  const setSession = useAuth((s) => s.setSession);
  const config = useConfig();

  const del = useMutation({
    mutationFn: () => api('/me', { method: 'DELETE' }),
    onSuccess: async () => {
      await setSession(null);
      toast('Tu cuenta fue eliminada.');
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  const logout = async () => {
    // Con el token del celular, el API deja de enviarle los avisos de esta cuenta
    const pushToken = (await getSavedPushToken().catch(() => null)) ?? undefined;
    if (session) await api('/auth/logout', { body: { refreshToken: session.refreshToken, pushToken } }).catch(() => undefined);
    await setSession(null);
    router.navigate('/');
  };

  const support = () => Linking.openURL(`https://wa.me/${config.data?.supportWhatsapp ?? ''}?text=${encodeURIComponent('Hola, necesito ayuda con ParkeaYa.')}`);
  const legal = (k: 'terminos' | 'privacidad') => config.data && Linking.openURL(config.data.legal[k]);

  if (!user) {
    return (
      <Screen>
        <View style={{ paddingTop: S.xl, gap: S.lg }}>
          <Logo size={34} />
          <Txt v="hero">Tu cuenta</Txt>
          <Card style={{ gap: S.md }}>
            <Txt v="h3">Inicia sesión para reservar</Txt>
            <Txt v="small">Guarda tus vehículos, paga con Culqi y recibe avisos de tu reserva. Si tienes una cochera, publícala como anfitrión.</Txt>
            <Button title="Iniciar sesión" onPress={() => router.push('/login')} />
            <Button title="Crear cuenta" variant="outline" onPress={() => router.push('/registro')} />
          </Card>
          <Card padded={false}>
            <MenuItem icon="logo-whatsapp" label="Ayuda y soporte" hint="Escríbenos por WhatsApp" onPress={support} />
            <MenuItem icon="document-text-outline" label="Términos y condiciones" onPress={() => legal('terminos')} />
            <MenuItem icon="shield-outline" label="Política de privacidad" onPress={() => legal('privacidad')} last />
          </Card>
        </View>
      </Screen>
    );
  }

  const isHost = user.role === 'anfitrion';
  return (
    <Screen>
      <View style={{ paddingTop: S.xl, gap: S.lg }}>
        <Txt v="hero">Tu cuenta</Txt>
        <Card style={{ flexDirection: 'row', gap: S.lg, alignItems: 'center' }}>
          <View style={{ width: 58, height: 58, borderRadius: R.tile + 4, backgroundColor: C.anil, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: F.displayHeavy, color: '#fff', fontSize: 22 }}>{initials(`${user.nombres} ${user.apellidoPaterno}`)}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt v="h3">{titleCase(`${user.nombres.split(' ')[0]} ${user.apellidoPaterno}`)}</Txt>
            <Txt v="caption">DNI {user.dni}</Txt>
            <Pill label={ROLE_LABELS[user.role] ?? user.role} tone="brand" />
          </View>
        </Card>
      </View>

      {user.role === 'conductor' ? (
        <Section title="Conductor">
          <Card padded={false}>
            <MenuItem icon="car-sport-outline" label="Mis vehículos" hint="Placas para tus reservas" onPress={() => router.push('/vehiculos')} />
            <MenuItem icon="receipt-outline" label="Mis reservas" onPress={() => router.navigate('/reservas')} last />
          </Card>
        </Section>
      ) : null}

      {isHost ? (
        <Section title="Anfitrión">
          <Card padded={false}>
            <MenuItem icon="business-outline" label="Mis sedes" onPress={() => router.navigate('/sedes')} />
            <MenuItem icon="calendar-outline" label="Reservas de mis sedes" onPress={() => router.push('/anfitrion/reservas')} />
            <MenuItem icon="people-outline" label="Operadores" hint="Personal de cada sede" onPress={() => router.push('/anfitrion/operadores')} />
            <MenuItem icon="pricetags-outline" label="Tipos de vehículo" onPress={() => router.push('/anfitrion/tipos')} />
            <MenuItem icon="card-outline" label="Método de cobro" onPress={() => router.push('/anfitrion/cobro')} />
            <MenuItem icon="bar-chart-outline" label="Reportes" hint="Exporta a Excel o PDF" onPress={() => router.push('/anfitrion/reportes')} last />
          </Card>
        </Section>
      ) : null}

      {user.role === 'admin' ? (
        <Section title="Administración">
          <Card padded={false}>
            <MenuItem icon="people-outline" label="Usuarios" onPress={() => router.push('/admin/usuarios')} />
            <MenuItem icon="list-outline" label="Registro de auditoría" onPress={() => router.push('/admin/auditoria')} last />
          </Card>
        </Section>
      ) : null}

      <Section title="Cuenta">
        <Card padded={false}>
          <MenuItem icon="notifications-outline" label="Notificaciones" onPress={() => router.push('/notificaciones')} />
          <MenuItem icon="person-outline" label="Datos personales" hint={user.email} onPress={() => router.push('/cuenta')} />
          <MenuItem icon="key-outline" label="Cambiar contraseña" onPress={() => router.push('/cuenta/password')} last />
        </Card>
      </Section>

      <Section title="Ayuda">
        <Card padded={false}>
          <MenuItem icon="logo-whatsapp" label="Ayuda y soporte" hint="Escríbenos por WhatsApp" onPress={support} />
          <MenuItem icon="document-text-outline" label="Términos y condiciones" onPress={() => legal('terminos')} />
          <MenuItem icon="shield-outline" label="Política de privacidad" onPress={() => legal('privacidad')} last />
        </Card>
      </Section>

      <View style={{ gap: S.sm, marginTop: S.xl }}>
        <Button title="Cerrar sesión" variant="outline" icon="log-out-outline" onPress={logout} />
        <Button
          title="Eliminar mi cuenta"
          variant="ghost"
          loading={del.isPending}
          onPress={async () => {
            const ok = await confirmDialog({
              title: '¿Eliminar tu cuenta?',
              message: 'Conservaremos el historial de reservas y pagos que exige la ley. No podrás eliminarla si tienes reservas activas o saldo pendiente.',
              confirmText: 'Eliminar cuenta',
              destructive: true,
            });
            if (ok) del.mutate();
          }}
        />
      </View>
    </Screen>
  );
}
