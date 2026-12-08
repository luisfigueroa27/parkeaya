import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { dayLabel, hour } from '@/lib/format';
import { Card, Empty, Loading, Screen, TopBar, Txt } from '@/components/ui';
import { C, S } from '@/theme';

interface A {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actor: string | null;
  createdAt: number;
}

export default function Auditoria() {
  const q = useQuery({ queryKey: ['audit'], queryFn: () => api<{ audit: A[] }>('/admin/audit') });
  return (
    <Screen>
      <TopBar title="Registro de auditoría" subtitle="Aprobaciones, liquidaciones y cambios sensibles" />
      {q.isLoading ? (
        <Loading />
      ) : q.data?.audit.length ? (
        <Card padded={false}>
          {q.data.audit.map((a, i) => (
            <View key={a.id} style={{ padding: S.lg, borderBottomWidth: i === q.data.audit.length - 1 ? 0 : 1, borderColor: C.line, gap: 2 }}>
              <Txt v="bodyStrong">{a.action.replace(/_/g, ' ')}</Txt>
              <Txt v="caption">
                {a.actor ?? 'Sistema'}, {a.entity} {a.entityId ?? ''}, {dayLabel(a.createdAt)} {hour(a.createdAt)}
              </Txt>
            </View>
          ))}
        </Card>
      ) : (
        <Empty icon="list-outline" title="Sin registros" />
      )}
    </Screen>
  );
}
