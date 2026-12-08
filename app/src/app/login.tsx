import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useConfig } from '@/lib/hooks';
import type { Session } from '@/lib/types';
import { Banner, Button, Card, Field, IconButton, LinkText, Screen, TopBar, Txt } from '@/components/ui';
import { Logo } from '@/components/brand';
import { Turnstile } from '@/components/Turnstile';
import { toast } from '@/components/Dialog';
import { C, S } from '@/theme';

const DEMO = [
  ['Conductor', 'conductor@demo.parkeaya.pe', 'Conductor2026'],
  ['Anfitrión', 'anfitrion@demo.parkeaya.pe', 'Anfitrion2026'],
  ['Operador', 'operador@demo.parkeaya.pe', 'Operador2026'],
  ['Súper admin', 'admin@demo.parkeaya.pe', 'Admin2026'],
] as const;

export default function Login() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const setSession = useAuth((s) => s.setSession);
  const config = useConfig();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tsKey, setTsKey] = useState(0);

  const login = useMutation({
    mutationFn: () => api<Session>('/auth/login', { body: { identifier: identifier.trim(), password, turnstileToken: token ?? undefined } }),
    onSuccess: async (s) => {
      await setSession(s);
      toast(`Hola, ${s.user.nombres.split(' ')[0].toLowerCase().replace(/^./, (c) => c.toUpperCase())}`);
      if (next) router.replace(next as never);
      else router.replace('/');
    },
    onError: () => {
      setToken(null);
      setTsKey((k) => k + 1);
    },
  });

  const demoMode = config.data?.paymentsMode === 'demo';

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View style={{ gap: S.lg }}>
        <Logo size={36} />
        <View style={{ gap: 4 }}>
          <Txt v="hero">Inicia sesión</Txt>
          <Txt v="body" color={C.muted}>
            Con tu DNI o correo electrónico.
          </Txt>
        </View>
        <View>
          <Field label="DNI o correo" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" keyboardType="email-address" autoComplete="username" placeholder="12345678 o tu@correo.com" />
          <Field
            label="Contraseña"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoComplete="password"
            placeholder="Tu contraseña"
            onSubmitEditing={() => login.mutate()}
            right={<IconButton icon={show ? 'eye-off-outline' : 'eye-outline'} label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} tone="clear" size={32} onPress={() => setShow(!show)} />}
          />
          <Turnstile onToken={setToken} resetKey={tsKey} />
        </View>
        {login.isError ? <Banner tone="bad" title={errorMessage(login.error)} /> : null}
        <Button title="Ingresar" onPress={() => login.mutate()} loading={login.isPending} disabled={!identifier || !password} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <LinkText title="¿Olvidaste tu contraseña?" onPress={() => router.push('/recuperar')} />
          <LinkText title="Crear cuenta" onPress={() => router.replace({ pathname: '/registro', params: next ? { next } : {} })} color={C.carmin} />
        </View>

        {demoMode ? (
          <Card style={{ gap: S.sm, marginTop: S.md }}>
            <Txt v="h3">Cuentas de demostración</Txt>
            <Txt v="caption">Visible solo cuando el servidor está en modo demo.</Txt>
            {DEMO.map(([rol, email, pw]) => (
              <Pressable
                key={email}
                onPress={() => {
                  setIdentifier(email);
                  setPassword(pw);
                }}
                style={({ pressed }) => ({ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}
              >
                <Txt v="smallStrong">{rol}</Txt>
                <Txt v="small">{email}</Txt>
              </Pressable>
            ))}
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
