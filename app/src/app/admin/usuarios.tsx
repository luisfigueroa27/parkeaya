import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { ROLE_LABELS, titleCase } from '@/lib/format';
import { Button, Card, Chip, ChipRow, Empty, Field, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { S } from '@/theme';

interface U {
  id: string;
  role: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  email: string;
  phone: string | null;
  active: boolean;
}

export default function Usuarios() {
  const qc = useQueryClient();
  const [role, setRole] = useState<string | null>(null);
  const [text, setText] = useState('');
  const dq = useDebounced(text.trim());
  const params = new URLSearchParams({ ...(role ? { role } : {}), ...(dq ? { q: dq } : {}) }).toString();
  const q = useQuery({ queryKey: ['admin-users', params], queryFn: () => api<{ users: U[] }>(`/admin/users?${params}`) });
  const toggle = useMutation({
    mutationFn: (u: U) => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  return (
    <Screen>
      <TopBar title="Usuarios" />
      <Field icon="search" value={text} onChangeText={setText} placeholder="DNI, correo o nombre" autoCapitalize="none" />
      <ChipRow>
        <Chip label="Todos" selected={!role} onPress={() => setRole(null)} />
        {Object.entries(ROLE_LABELS).map(([k, l]) => (
          <Chip key={k} label={l} selected={role === k} onPress={() => setRole(k)} />
        ))}
      </ChipRow>
      <Section title={`${q.data?.users.length ?? 0} usuarios`}>
        {q.isLoading ? (
          <Loading />
        ) : q.data?.users.length ? (
          q.data.users.map((u) => (
            <Card key={u.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, opacity: u.active ? 1 : 0.6 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyStrong">{titleCase(`${u.nombres} ${u.apellidoPaterno}`)}</Txt>
                <Txt v="caption">
                  DNI {u.dni}, {u.email}
                </Txt>
                <Pill label={ROLE_LABELS[u.role] ?? u.role} tone="brand" />
              </View>
              {u.role !== 'admin' ? <Button title={u.active ? 'Desactivar' : 'Activar'} size="sm" variant="outline" full={false} onPress={() => toggle.mutate(u)} /> : null}
            </Card>
          ))
        ) : (
          <Empty icon="people-outline" title="Sin resultados" />
        )}
      </Section>
    </Screen>
  );
}
