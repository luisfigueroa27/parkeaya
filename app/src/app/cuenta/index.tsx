import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth, useUser } from '@/lib/auth';
import { titleCase } from '@/lib/format';
import type { User } from '@/lib/types';
import { Banner, Button, Card, Field, KV, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { S } from '@/theme';

export default function Cuenta() {
  const user = useUser()!;
  const updateUser = useAuth((s) => s.updateUser);
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const save = useMutation({
    mutationFn: () => api<{ user: User }>('/me', { method: 'PATCH', body: { email: email.trim(), ...(phone ? { phone } : {}) } }),
    onSuccess: async (r) => {
      await updateUser(r.user);
      toast('Datos actualizados');
    },
  });
  if (!user) return null;
  return (
    <Screen>
      <TopBar title="Datos personales" />
      <Card>
        <KV k="Nombres" v={titleCase(user.nombres)} />
        <KV k="Apellidos" v={titleCase(`${user.apellidoPaterno} ${user.apellidoMaterno}`)} />
        <KV k="DNI" v={user.dni} last={!user.birthdate} />
        {user.birthdate ? <KV k="Nacimiento" v={user.birthdate.split('-').reverse().join('/')} last /> : null}
      </Card>
      <Txt v="caption" style={{ marginTop: S.sm }}>
        Tu nombre y DNI vienen de RENIEC y no se pueden editar.
      </Txt>
      <Section title="Contacto">
        <Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Celular" value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, '').slice(0, 9))} keyboardType="phone-pad" />
        {save.isError ? <Banner tone="bad" title={errorMessage(save.error)} /> : null}
        <Button title="Guardar cambios" onPress={() => save.mutate()} loading={save.isPending} />
      </Section>
    </Screen>
  );
}
