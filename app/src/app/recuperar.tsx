import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { Banner, Button, Field, Screen, TopBar, Txt } from '@/components/ui';
import { Turnstile } from '@/components/Turnstile';
import { toast } from '@/components/Dialog';
import { C, S } from '@/theme';

export default function Recuperar() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const forgot = useMutation({
    mutationFn: () => api('/auth/password/forgot', { body: { email: email.trim(), turnstileToken: token ?? undefined } }),
    onSuccess: () => setSent(true),
  });
  const reset = useMutation({
    mutationFn: () => api('/auth/password/reset', { body: { email: email.trim(), code, password } }),
    onSuccess: () => {
      toast('Contraseña actualizada. Ya puedes ingresar.');
      router.replace('/login');
    },
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar />
      <View style={{ gap: S.lg }}>
        <Txt v="hero">Recupera tu acceso</Txt>
        {!sent ? (
          <>
            <Txt v="body" color={C.muted}>
              Te enviaremos un código de 6 dígitos a tu correo.
            </Txt>
            <View>
              <Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="tu@correo.com" />
              <Turnstile onToken={setToken} />
            </View>
            {forgot.isError ? <Banner tone="bad" title={errorMessage(forgot.error)} /> : null}
            <Button title="Enviar código" onPress={() => forgot.mutate()} loading={forgot.isPending} disabled={!email.includes('@')} />
          </>
        ) : (
          <>
            <Banner tone="info" title="Revisa tu correo" text={`Si ${email} está registrado, recibirás un código que vence en 15 minutos.`} />
            <View>
              <Field label="Código" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="123456" />
              <Field label="Nueva contraseña" value={password} onChangeText={setPassword} secureTextEntry placeholder="Mínimo 8 caracteres, con números" />
            </View>
            {reset.isError ? <Banner tone="bad" title={errorMessage(reset.error)} /> : null}
            <Button title="Cambiar contraseña" onPress={() => reset.mutate()} loading={reset.isPending} disabled={code.length !== 6 || password.length < 8} />
          </>
        )}
      </View>
    </Screen>
  );
}
