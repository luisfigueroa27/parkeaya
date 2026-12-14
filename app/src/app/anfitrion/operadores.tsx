import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { titleCase } from '@/lib/format';
import type { HostSede } from '@/lib/host';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { confirmDialog, toast } from '@/components/Dialog';
import { C, S } from '@/theme';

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

interface DniInfo {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  demo: boolean;
}

const fullName = (d: { nombres: string; apellidoPaterno: string; apellidoMaterno?: string }) =>
  titleCase([d.nombres, d.apellidoPaterno, d.apellidoMaterno].filter(Boolean).join(' '));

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
  const [moving, setMoving] = useState<string | null>(null);

  // Apenas se completan los 8 dígitos se consulta RENIEC y se muestra el nombre debajo del DNI
  const reniec = useQuery({
    queryKey: ['operator-dni', dni],
    queryFn: () => api<DniInfo>('/host/operators/dni', { body: { dni } }),
    enabled: open && dni.length === 8,
    retry: false,
    staleTime: Infinity,
  });
  const person = dni.length === 8 ? reniec.data : undefined;

  const reset = () => {
    setOpen(false);
    setDni('');
    setEmail('');
    setPhone('');
    setPassword('');
    setSedeId(null);
  };

  const create = useMutation({
    mutationFn: () => api<{ nombres: string }>('/host/operators', { body: { dni, email: email.trim(), password, sedeId, ...(phone ? { phone } : {}) } }),
    onSuccess: (r) => {
      toast(`Operador ${titleCase(r.nombres.split(' ')[0] ?? '')} creado`);
      reset();
      qc.invalidateQueries({ queryKey: ['operators'] });
    },
  });
  const toggle = useMutation({
    mutationFn: (o: Operator) => api(`/host/operators/${o.id}`, { method: 'PATCH', body: { active: !o.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['operators'] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const move = useMutation({
    mutationFn: ({ o, to }: { o: Operator; to: HostSede }) => api(`/host/operators/${o.id}`, { method: 'PATCH', body: { sedeId: to.id } }),
    onSuccess: (_r, { o, to }) => {
      toast(`${titleCase(o.nombres.split(' ')[0] ?? '')} ahora opera ${to.name}`);
      setMoving(null);
      qc.invalidateQueries({ queryKey: ['operators'] });
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  const askMove = async (o: Operator, to: HostSede) => {
    const ok = await confirmDialog({
      title: `¿Mover a ${titleCase(o.nombres.split(' ')[0] ?? '')} a ${to.name}?`,
      message: 'Dejará de operar su cochera actual de inmediato y tendrá que volver a iniciar sesión en la app.',
      confirmText: 'Cambiar cochera',
    });
    if (ok) move.mutate({ o, to });
  };

  const approved = (sedes.data?.sedes ?? []).filter((s) => s.status === 'aprobada');
  return (
    <Screen>
      <TopBar title="Operadores" />
      <Txt v="small">Cada operador trabaja en una sola sede: registra entradas, salidas y cobros. No ve tus finanzas.</Txt>
      {open ? (
        <Section title="Nuevo operador">
          <Card>
            <Field
              label="DNI"
              value={dni}
              onChangeText={(v) => setDni(v.replace(/\D/g, '').slice(0, 8))}
              keyboardType="number-pad"
              placeholder="8 dígitos"
              maxLength={8}
              error={dni.length === 8 && reniec.isError ? errorMessage(reniec.error) : null}
              hint={dni.length < 8 ? 'Al completar los 8 dígitos verás su nombre según RENIEC.' : undefined}
            />
            {dni.length === 8 && reniec.isFetching ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.sm, marginTop: -S.sm, marginBottom: S.md }}>
                <ActivityIndicator size="small" color={C.anil} />
                <Txt v="caption">Consultando RENIEC…</Txt>
              </View>
            ) : null}
            {person ? (
              <View
                accessibilityLabel={`Nombre según RENIEC: ${fullName(person)}`}
                style={{ backgroundColor: C.piedra, borderRadius: 14, padding: S.md, gap: 4, marginTop: -S.sm, marginBottom: S.md }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="person-circle-outline" size={18} color={C.anil} />
                  <Txt v="bodyStrong" style={{ flex: 1 }}>
                    {fullName(person)}
                  </Txt>
                </View>
                {person.demo ? <Pill tone="warn" label="Modo demo: nombre de prueba" /> : <Pill tone="ok" icon="checkmark" label="Validado con RENIEC" />}
              </View>
            ) : null}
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
              <Button title="Crear operador" onPress={() => create.mutate()} loading={create.isPending} disabled={!person || !email || password.length < 8 || !sedeId} />
              <Button title="Cancelar" variant="ghost" onPress={reset} />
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
          q.data.operators.map((o) => {
            const others = approved.filter((s) => s.id !== o.sedeId);
            return (
              <Card key={o.id} style={{ gap: S.md, opacity: o.active ? 1 : 0.6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: S.md }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt v="bodyStrong">{titleCase(`${o.nombres} ${o.apellidoPaterno}`)}</Txt>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons name="business-outline" size={13} color={C.muted} />
                      <Txt v="caption">{o.sedeName ?? 'Sin sede'}</Txt>
                    </View>
                    <Txt v="caption">{o.email}</Txt>
                  </View>
                  {!o.active ? <Pill label="Inactivo" /> : null}
                </View>
                {moving === o.id ? (
                  <View style={{ gap: S.sm }}>
                    <Txt v="smallStrong">Mover a otra cochera</Txt>
                    {others.length ? (
                      <ChipRow scroll={false}>
                        {others.map((s) => (
                          <Chip key={s.id} label={s.name} icon="swap-horizontal" disabled={move.isPending} onPress={() => askMove(o, s)} />
                        ))}
                      </ChipRow>
                    ) : (
                      <Txt v="caption">No tienes otra cochera aprobada.</Txt>
                    )}
                    <Button title="Cancelar" size="sm" variant="ghost" onPress={() => setMoving(null)} />
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: S.sm }}>
                    {o.active ? (
                      <Button title="Cambiar cochera" icon="swap-horizontal" size="sm" variant="outline" full={false} style={{ flex: 1 }} onPress={() => setMoving(o.id)} />
                    ) : null}
                    <Button
                      title={o.active ? 'Desactivar' : 'Activar'}
                      size="sm"
                      variant="outline"
                      full={false}
                      style={{ flex: 1 }}
                      loading={toggle.isPending && toggle.variables?.id === o.id}
                      onPress={() => toggle.mutate(o)}
                    />
                  </View>
                )}
              </Card>
            );
          })
        ) : (
          <Empty icon="people-outline" title="Aún no tienes operadores" />
        )}
      </Section>
    </Screen>
  );
}
