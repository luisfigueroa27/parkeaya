import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { titleCase } from '@/lib/format';
import type { HostSede } from '@/lib/host';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { S } from '@/theme';

interface Operator {
  id: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  email: string;
  phone: string | null;
  active: boolean;
  sedeId: string;
  sedeName: string | null;
}

export default function Operadores() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['operators'], queryFn: () => api<{ operators: Operator[] }>('/host/operators') });
  const sedes = useQuery({ queryKey: ['host-sedes'], queryFn: () => api<{ sedes: HostSede[] }>('/host/sedes') });
  const [open, setOpen] = useState(false);
  const [dni, setDni] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [sedeId, setSedeId] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => api<{ nombres: string }>('/host/operators', { body: { dni, email: email.trim(), password, sedeId, ...(phone ? { phone } : {}) } }),
    onSuccess: (r) => {
      toast(`Operador ${titleCase(r.nombres.split(' ')[0] ?? '')} creado`);
      setOpen(false);
      setDni('');
      setEmail('');
      setPhone('');
      setPassword('');
      qc.invalidateQueries({ queryKey: ['operators'] });
    },
  });
  const toggle = useMutation({
    mutationFn: (o: Operator) => api(`/host/operators/${o.id}`, { method: 'PATCH', body: { active: !o.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operators'] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  const approved = (sedes.data?.sedes ?? []).filter((s) => s.status === 'aprobada');
  return (
    <Screen>
      <TopBar title="Operadores" />
      <Txt v="small">Cada operador trabaja en una sola sede: registra entradas, salidas y cobros. No ve tus finanzas.</Txt>
      {open ? (
        <Section title="Nuevo operador">
          <Card>
            <Field label="DNI" value={dni} onChangeText={(v) => setDni(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" hint="Validamos el nombre con RENIEC." />
            <Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
            <Field label="Celular (opcional)" value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, '').slice(0, 9))} keyboardType="phone-pad" />
            <Field label="Contraseña temporal" value={password} onChangeText={setPassword} secureTextEntry hint="Compártela en persona; podrá cambiarla luego." />
            <Txt v="smallStrong" style={{ marginBottom: S.sm }}>
              Sede asignada
            </Txt>
            <ChipRow scroll={false}>
              {approved.map((s) => (
                <Chip key={s.id} label={s.name} selected={sedeId === s.id} onPress={() => setSedeId(s.id)} />
              ))}
            </ChipRow>
            {!approved.length ? <Txt v="caption">Necesitas una sede aprobada para asignar operadores.</Txt> : null}
            {create.isError ? <View style={{ marginTop: S.md }}><Banner tone="bad" title={errorMessage(create.error)} /></View> : null}
            <View style={{ gap: S.sm, marginTop: S.md }}>
              <Button title="Crear operador" onPress={() => create.mutate()} loading={create.isPending} disabled={dni.length !== 8 || !email || password.length < 8 || !sedeId} />
              <Button title="Cancelar" variant="ghost" onPress={() => setOpen(false)} />
            </View>
          </Card>
        </Section>
      ) : (
        <View style={{ marginTop: S.lg }}>
          <Button title="Agregar operador" icon="person-add-outline" onPress={() => setOpen(true)} />
        </View>
      )}
      <Section title="Equipo">
        {q.isLoading ? (
          <Loading />
        ) : q.data?.operators.length ? (
          q.data.operators.map((o) => (
            <Card key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, opacity: o.active ? 1 : 0.6 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyStrong">{titleCase(`${o.nombres} ${o.apellidoPaterno}`)}</Txt>
                <Txt v="caption">{o.sedeName ?? 'Sin sede'}</Txt>
                <Txt v="caption">{o.email}</Txt>
              </View>
              {!o.active ? <Pill label="Inactivo" /> : null}
              <Button title={o.active ? 'Desactivar' : 'Activar'} size="sm" variant="outline" full={false} onPress={() => toggle.mutate(o)} />
            </Card>
          ))
        ) : (
          <Empty icon="people-outline" title="Aún no tienes operadores" />
        )}
      </Section>
    </Screen>
  );
}
