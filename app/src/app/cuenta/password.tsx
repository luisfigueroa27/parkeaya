import { useState } from 'react';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { Banner, Button, Field, Screen, TopBar } from '@/components/ui';
import { toast } from '@/components/Dialog';

export default function CambiarPassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const save = useMutation({
    mutationFn: () => api('/me/password', { body: { current, next } }),
    onSuccess: () => {
      toast('Contraseña actualizada');
      router.back();
    },
  });
  return (
    <Screen>
      <TopBar title="Cambiar contraseña" />
      <Field label="Contraseña actual" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field label="Nueva contraseña" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint="Mínimo 8 caracteres, con letras y números." />
      <Field label="Repite la nueva contraseña" value={next2} onChangeText={setNext2} secureTextEntry error={next2 && next2 !== next ? 'No coincide' : null} />
      {save.isError ? <Banner tone="bad" title={errorMessage(save.error)} /> : null}
      <Button title="Guardar" onPress={() => save.mutate()} loading={save.isPending} disabled={!current || next.length < 8 || next !== next2} />
    </Screen>
  );
}
