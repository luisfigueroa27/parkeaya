import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { S } from '@/theme';

interface Space {
  id: string;
  label: string;
  active: boolean;
  vehicleTypeIds: string[];
}

export default function Espacios() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['spaces', id], queryFn: () => api<{ spaces: Space[] }>(`/host/sedes/${id}/spaces`) });
  const types = useQuery({ queryKey: ['host-vehicle-types'], queryFn: () => api<{ vehicleTypes: { id: string; name: string; active: boolean }[] }>('/host/vehicle-types') });
  const [label, setLabel] = useState('');
  const [sel, setSel] = useState<string[]>(['vt_auto']);
  const names = new Map((types.data?.vehicleTypes ?? []).map((t) => [t.id, t.name]));

  const add = useMutation({
    mutationFn: () => api(`/host/sedes/${id}/spaces`, { body: { label: label.trim().toUpperCase(), vehicleTypeIds: sel } }),
    onSuccess: () => {
      setLabel('');
      toast('Espacio agregado');
      qc.invalidateQueries({ queryKey: ['spaces', id] });
      qc.invalidateQueries({ queryKey: ['host-sede', id] });
    },
  });
  const toggle = useMutation({
    mutationFn: (s: Space) => api(`/host/spaces/${s.id}`, { method: 'PATCH', body: { active: !s.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['spaces', id] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  return (
    <Screen>
      <TopBar title="Espacios numerados" />
      <Txt v="small">Úsalos si tus espacios tienen número o nombre. El conductor puede elegir uno al reservar.</Txt>
      <Section title="Agregar espacio">
        <Card>
          <Field label="Nombre o número" value={label} onChangeText={setLabel} placeholder="A-01" autoCapitalize="characters" maxLength={20} />
          <Txt v="smallStrong" style={{ marginBottom: S.sm }}>
            Vehículos que admite
          </Txt>
          <ChipRow scroll={false}>
            {(types.data?.vehicleTypes ?? [])
              .filter((t) => t.active)
              .map((t) => (
                <Chip key={t.id} label={t.name} selected={sel.includes(t.id)} onPress={() => setSel(sel.includes(t.id) ? sel.filter((x) => x !== t.id) : [...sel, t.id])} />
              ))}
          </ChipRow>
          {add.isError ? <View style={{ marginTop: S.md }}><Banner tone="bad" title={errorMessage(add.error)} /></View> : null}
          <View style={{ marginTop: S.md }}>
            <Button title="Agregar" onPress={() => add.mutate()} loading={add.isPending} disabled={!label.trim() || !sel.length} />
          </View>
        </Card>
      </Section>
      <Section title="Espacios">
        {q.isLoading ? (
          <Loading />
        ) : q.data?.spaces.length ? (
          q.data.spaces.map((s) => (
            <Card key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, opacity: s.active ? 1 : 0.6 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt v="h3">{s.label}</Txt>
                <Txt v="caption">{s.vehicleTypeIds.map((t) => names.get(t) ?? t).join(', ')}</Txt>
              </View>
              {!s.active ? <Pill label="Inactivo" /> : null}
              <Button title={s.active ? 'Desactivar' : 'Activar'} size="sm" variant="outline" full={false} onPress={() => toggle.mutate(s)} />
            </Card>
          ))
        ) : (
          <Empty icon="grid-outline" title="Sin espacios numerados" text="Si no los necesitas, basta con la capacidad general de la sede." />
        )}
      </Section>
    </Screen>
  );
}
