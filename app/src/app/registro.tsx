import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useConfig } from '@/lib/hooks';
import { titleCase } from '@/lib/format';
import type { Session } from '@/lib/types';
import { Banner, Button, Card, Field, IconButton, Pill, Screen, TopBar, Txt } from '@/components/ui';
import { Turnstile } from '@/components/Turnstile';
import { toast } from '@/components/Dialog';
import { C, R, S } from '@/theme';

interface DniResult {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  demo: boolean;
  ticket: string;
}

type Role = 'conductor' | 'anfitrion';

function RoleCard({ role, on, onPress }: { role: Role; on: boolean; onPress: () => void }) {
  const info = role === 'conductor' ? { icon: 'car-sport' as const, t: 'Busco cochera', d: 'Reserva y paga desde la app' } : { icon: 'business' as const, t: 'Tengo una cochera', d: 'Publica tus espacios y cobra' };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={{ flex: 1, padding: S.lg, borderRadius: R.card, borderWidth: on ? 2 : 1, borderColor: on ? C.anil : C.line, backgroundColor: on ? C.anilSoft : C.surface, gap: 6 }}
    >
      <Ionicons name={info.icon} size={24} color={C.anil} />
      <Txt v="bodyStrong">{info.t}</Txt>
      <Txt v="caption">{info.d}</Txt>
    </Pressable>
  );
}

/** "15/08/1998" → "1998-08-15" */
function toIso(d: string) {
  const m = d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function maskDate(v: string) {
  const digits = v.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export default function Registro() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const setSession = useAuth((s) => s.setSession);
  const config = useConfig();
  const [role, setRole] = useState<Role>('conductor');
  const [dni, setDni] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [tsKey, setTsKey] = useState(0);
  const [verified, setVerified] = useState<DniResult | null>(null);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birth, setBirth] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [terms, setTerms] = useState(false);

  const checkDni = useMutation({
    mutationFn: () => api<DniResult>('/auth/dni', { body: { dni, turnstileToken: token ?? undefined } }),
    onSuccess: setVerified,
    onError: () => {
      setToken(null);
      setTsKey((k) => k + 1);
    },
  });

  const birthIso = birth ? toIso(birth) : null;
  const pwError = password && (password.length < 8 || !/\d/.test(password) || !/[A-Za-z]/.test(password)) ? 'Usa 8 caracteres o más, con letras y números.' : null;
  const mismatch = password2 && password !== password2 ? 'Las contraseñas no coinciden.' : null;

  const register = useMutation({
    mutationFn: () =>
      api<Session>('/auth/register', {
        body: { ticket: verified!.ticket, email: email.trim(), phone: phone.trim(), password, role, acceptTerms: terms, ...(birthIso ? { birthdate: birthIso } : {}) },
      }),
    onSuccess: async (s) => {
      await setSession(s);
      toast('¡Cuenta creada!');
      if (s.user.role === 'anfitrion') router.replace('/sedes');
      else if (next) router.replace(next as never);
      else router.replace('/vehiculos');
    },
  });

  const canRegister = verified && email && /^9\d{8}$/.test(phone) && !pwError && password && password === password2 && terms && (role === 'conductor' ? !birth || birthIso : birthIso);

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View style={{ gap: S.lg }}>
        <View style={{ gap: 4 }}>
          <Txt v="hero">Crea tu cuenta</Txt>
          <Txt v="body" color={C.muted}>
            Validamos tu DNI con RENIEC para que las cocheras sepan quién reserva.
          </Txt>
        </View>

        <View style={{ flexDirection: 'row', gap: S.md }}>
          <RoleCard role="conductor" on={role === 'conductor'} onPress={() => setRole('conductor')} />
          <RoleCard role="anfitrion" on={role === 'anfitrion'} onPress={() => setRole('anfitrion')} />
        </View>

        {!verified ? (
          <View>
            <Field label="DNI" value={dni} onChangeText={(v) => setDni(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" placeholder="8 dígitos" maxLength={8} />
            <Turnstile onToken={setToken} resetKey={tsKey} />
            {checkDni.isError ? <Banner tone="bad" title={errorMessage(checkDni.error)} /> : null}
            <View style={{ marginTop: S.md }}>
              <Button title="Validar DNI" variant="dark" icon="id-card-outline" onPress={() => checkDni.mutate()} loading={checkDni.isPending} disabled={dni.length !== 8} />
            </View>
          </View>
        ) : (
          <>
            <Card style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt v="caption">DNI {verified.dni}</Txt>
                {verified.demo ? <Pill tone="warn" label="Modo demo" /> : <Pill tone="ok" icon="checkmark" label="Validado con RENIEC" />}
              </View>
              <Txt v="h3">{titleCase(`${verified.nombres} ${verified.apellidoPaterno} ${verified.apellidoMaterno}`)}</Txt>
              <Pressable onPress={() => setVerified(null)} hitSlop={8}>
                <Txt v="caption" color={C.anil}>
                  No soy yo, cambiar DNI
                </Txt>
              </Pressable>
            </Card>
            <View>
              <Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="tu@correo.com" />
              <Field label="Celular" value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, '').slice(0, 9))} keyboardType="phone-pad" placeholder="9XXXXXXXX" hint="Para avisos de tu reserva y soporte." />
              <Field
                label={role === 'anfitrion' ? 'Fecha de nacimiento' : 'Fecha de nacimiento (opcional)'}
                value={birth}
                onChangeText={(v) => setBirth(maskDate(v))}
                keyboardType="number-pad"
                placeholder="DD/MM/AAAA"
                error={birth.length === 10 && !birthIso ? 'Fecha inválida' : null}
              />
              <Field label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="Mínimo 8 caracteres" error={pwError} />
              <Field label="Repite la contraseña" value={password2} onChangeText={setPassword2} secureTextEntry autoComplete="new-password" error={mismatch} />
            </View>
            <Pressable onPress={() => setTerms(!terms)} style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start' }} accessibilityRole="checkbox" accessibilityState={{ checked: terms }}>
              <IconButton icon={terms ? 'checkbox' : 'square-outline'} label="Aceptar términos" tone="clear" size={28} onPress={() => setTerms(!terms)} />
              <Txt v="small" style={{ flex: 1 }}>
                Acepto los{' '}
                <Txt v="smallStrong" color={C.anil} onPress={() => config.data && Linking.openURL(config.data.legal.terminos)}>
                  términos y condiciones
                </Txt>{' '}
                y la{' '}
                <Txt v="smallStrong" color={C.anil} onPress={() => config.data && Linking.openURL(config.data.legal.privacidad)}>
                  política de privacidad
                </Txt>
                .
              </Txt>
            </Pressable>
            {register.isError ? <Banner tone="bad" title={errorMessage(register.error)} /> : null}
            <Button title="Crear cuenta" onPress={() => register.mutate()} loading={register.isPending} disabled={!canRegister} />
          </>
        )}
      </View>
    </Screen>
  );
}
