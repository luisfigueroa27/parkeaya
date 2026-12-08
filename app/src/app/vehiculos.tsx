import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useVehicleTypes } from '@/lib/hooks';
import type { Vehicle } from '@/lib/types';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { VehicleIcon } from '@/components/brand';
import { toast } from '@/components/Dialog';
import { C, R, S } from '@/theme';

export default function Vehiculos() {
  const qc = useQueryClient();
  const types = useVehicleTypes();
  const q = useQuery({ queryKey: ['vehicles'], queryFn: () => api<{ vehicles: Vehicle[] }>('/me/vehicles') });
  const [editing, setEditing] = useState<Vehicle | 'nuevo' | null>(null);
  const [plate, setPlate] = useState('');
  const [typeId, setTypeId] = useState('vt_auto');
  const [alias, setAlias] = useState('');

  const open = (v: Vehicle | 'nuevo') => {
    setEditing(v);
    setPlate(v === 'nuevo' ? '' : v.plate);
    setTypeId(v === 'nuevo' ? 'vt_auto' : v.vehicleTypeId);
    setAlias(v === 'nuevo' ? '' : v.alias ?? '');
  };

  const save = useMutation({
    mutationFn: () =>
      editing === 'nuevo'
        ? api('/me/vehicles', { body: { plate, vehicleTypeId: typeId, ...(alias ? { alias } : {}) } })
        : api(`/me/vehicles/${(editing as Vehicle).id}`, { method: 'PATCH', body: { plate, vehicleTypeId: typeId, alias } }),
    onSuccess: () => {
      toast(editing === 'nuevo' ? 'Vehículo agregado' : 'Vehículo actualizado');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
  const toggle = useMutation({
    mutationFn: (v: Vehicle) => api(`/me/vehicles/${v.id}`, { method: 'PATCH', body: { active: !v.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicles'] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  const list = q.data?.vehicles ?? [];
  return (
    <Screen>
      <TopBar title="Mis vehículos" />
      {editing ? (
        <Card style={{ gap: S.sm }}>
          <Txt v="h3">{editing === 'nuevo' ? 'Nuevo vehículo' : 'Editar vehículo'}</Txt>
          <Field label="Placa" value={plate} onChangeText={(v) => setPlate(v.toUpperCase())} autoCapitalize="characters" placeholder="ABC-123" maxLength={8} />
          <Txt v="smallStrong">Tipo</Txt>
          <ChipRow scroll={false}>
            {(types.data?.vehicleTypes ?? []).map((t) => (
              <Chip key={t.id} label={t.name} selected={typeId === t.id} onPress={() => setTypeId(t.id)} />
            ))}
          </ChipRow>
          <View style={{ height: S.sm }} />
          <Field label="Alias (opcional)" value={alias} onChangeText={setAlias} placeholder="Auto de la familia" maxLength={40} />
          {save.isError ? <Banner tone="bad" title={errorMessage(save.error)} /> : null}
          <Button title="Guardar" onPress={() => save.mutate()} loading={save.isPending} disabled={plate.length < 5} />
          <Button title="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <Button title="Agregar vehículo" icon="add" onPress={() => open('nuevo')} />
      )}

      <Section title="Registrados">
        {q.isLoading ? (
          <Loading />
        ) : list.length ? (
          list.map((v) => (
            <Pressable key={v.id} onPress={() => open(v)} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.md, backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, opacity: v.active ? 1 : 0.6 }}>
              <View style={{ width: 44, height: 44, borderRadius: R.tile, backgroundColor: C.anilSoft, alignItems: 'center', justifyContent: 'center' }}>
                <VehicleIcon name={v.icon} size={22} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="h3">{v.plate}</Txt>
                <Txt v="caption">
                  {v.vehicleTypeName}
                  {v.alias ? `, ${v.alias}` : ''}
                </Txt>
              </View>
              {!v.active ? <Pill label="Inactivo" /> : null}
              <Button title={v.active ? 'Desactivar' : 'Activar'} size="sm" variant="outline" full={false} onPress={() => toggle.mutate(v)} />
            </Pressable>
          ))
        ) : (
          <Empty icon="car-sport-outline" title="Aún no registras vehículos" text="Agrega la placa del vehículo con el que vas a reservar." />
        )}
        <Txt v="caption">Un vehículo desactivado no se puede usar en nuevas reservas, pero conserva su historial.</Txt>
      </Section>
      {list.some((v) => v.active) && router.canGoBack() ? (
        <View style={{ marginTop: S.xl }}>
          <Button title="Listo" variant="dark" onPress={() => router.back()} />
        </View>
      ) : null}
    </Screen>
  );
}
