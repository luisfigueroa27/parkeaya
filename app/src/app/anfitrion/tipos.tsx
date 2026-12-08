import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { Banner, Button, Card, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { confirmDialog, toast } from '@/components/Dialog';
import { S } from '@/theme';

interface VT {
  id: string;
  name: string;
  custom: boolean;
  active: boolean;
}

export default function Tipos() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['host-vehicle-types'], queryFn: () => api<{ vehicleTypes: VT[] }>('/host/vehicle-types') });
  const [name, setName] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['host-vehicle-types'] });
  const add = useMutation({
    mutationFn: () => api('/host/vehicle-types', { body: { name: name.trim() } }),
    onSuccess: () => {
      setName('');
      toast('Tipo agregado. Actívalo en tus sedes.');
      refresh();
    },
  });
  const toggle = useMutation({ mutationFn: (t: VT) => api(`/host/vehicle-types/${t.id}`, { method: 'PATCH', body: { active: !t.active } }), onSuccess: refresh, onError: (e) => toast(errorMessage(e), 'bad') });
  const remove = useMutation({
    mutationFn: (t: VT) => api<{ deleted?: boolean; deactivated?: boolean }>(`/host/vehicle-types/${t.id}`, { method: 'DELETE' }),
    onSuccess: (r) => {
      toast(r.deleted ? 'Tipo eliminado' : 'Tiene historial: lo desactivamos para conservarlo');
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const list = q.data?.vehicleTypes ?? [];

  return (
    <Screen>
      <TopBar title="Tipos de vehículo" />
      <Txt v="small">Auto, moto y camioneta vienen por defecto. Agrega otros (mototaxi, bus, furgoneta) para registrar entradas sin reserva.</Txt>
      <Section title="Nuevo tipo">
        <Card>
          <Field label="Nombre" value={name} onChangeText={setName} placeholder="Mototaxi" maxLength={30} />
          {add.isError ? <Banner tone="bad" title={errorMessage(add.error)} /> : null}
          <Button title="Agregar" onPress={() => add.mutate()} loading={add.isPending} disabled={name.trim().length < 2} />
        </Card>
      </Section>
      <Section title="Tipos disponibles">
        {q.isLoading ? (
          <Loading />
        ) : (
          list.map((t) => (
            <Card key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, opacity: t.active ? 1 : 0.6 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt v="bodyStrong">{t.name}</Txt>
                <Pill label={t.custom ? 'Personalizado' : 'Predefinido'} tone={t.custom ? 'brand' : 'neutral'} />
              </View>
              {t.custom ? (
                <View style={{ flexDirection: 'row', gap: S.sm }}>
                  <Button title={t.active ? 'Desactivar' : 'Activar'} size="sm" variant="outline" full={false} onPress={() => toggle.mutate(t)} />
                  <Button
                    title="Eliminar"
                    size="sm"
                    variant="danger"
                    full={false}
                    onPress={async () => (await confirmDialog({ title: `¿Eliminar "${t.name}"?`, message: 'Si ya tiene entradas o reservas, se desactivará para conservar el historial.', destructive: true, confirmText: 'Eliminar' })) && remove.mutate(t)}
                  />
                </View>
              ) : null}
            </Card>
          ))
        )}
      </Section>
    </Screen>
  );
}
