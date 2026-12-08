import { useState } from 'react';
import { Linking, RefreshControl, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { dayLabel, soles, titleCase } from '@/lib/format';
import { WITHDRAWAL_STATUS } from '@/lib/host';
import { pickAndUpload } from '@/lib/upload';
import { Button, Card, Chip, ChipRow, Empty, Field, KV, Loading, Pill, Screen, Section, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { C, S } from '@/theme';

interface W {
  id: string;
  amountCents: number;
  status: string;
  reason: string | null;
  requestedAt: number;
  paidAt: number | null;
  host: { id: string; name: string; phone: string | null };
  payout: { kind: string; bank?: string; account_number?: string; cci?: string; wallet_phone?: string; holder?: string } | null;
  receiptUrl: string | null;
}

type St = 'solicitada' | 'aprobada' | 'pagada' | 'rechazada';

export default function Liquidaciones() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<St>('solicitada');
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['admin-withdrawals', status], queryFn: () => api<{ withdrawals: W[] }>(`/admin/withdrawals?status=${status}`) });
  const refresh = (msg: string) => {
    toast(msg);
    qc.invalidateQueries({ queryKey: ['admin-withdrawals'] });
    qc.invalidateQueries({ queryKey: ['admin-summary'] });
  };
  const approve = useMutation({ mutationFn: (id: string) => api(`/admin/withdrawals/${id}/approve`, { method: 'POST' }), onSuccess: () => refresh('Liquidación aprobada'), onError: (e) => toast(errorMessage(e), 'bad') });
  const reject = useMutation({
    mutationFn: (id: string) => api(`/admin/withdrawals/${id}/reject`, { body: { reason } }),
    onSuccess: () => {
      setRejectId(null);
      setReason('');
      refresh('Liquidación rechazada; el saldo vuelve al anfitrión');
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const pay = useMutation({
    mutationFn: async ({ id, withReceipt }: { id: string; withReceipt: boolean }) => {
      if (withReceipt) {
        const r = await pickAndUpload(`/admin/withdrawals/${id}/pay`);
        if (!r) throw new Error('No elegiste el comprobante.');
        return r;
      }
      return api(`/admin/withdrawals/${id}/pay`, { method: 'POST' });
    },
    onSuccess: () => refresh('Transferencia registrada; avisamos al anfitrión'),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.anil} />}>
      <View style={{ paddingTop: S.lg, gap: S.md }}>
        <Txt v="hero">Liquidaciones</Txt>
        <Txt v="small">Plazo previsto: 1 a 2 días hábiles desde la solicitud.</Txt>
        <ChipRow>
          {(['solicitada', 'aprobada', 'pagada', 'rechazada'] as St[]).map((s) => (
            <Chip key={s} label={WITHDRAWAL_STATUS[s]!.label} selected={status === s} onPress={() => setStatus(s)} />
          ))}
        </ChipRow>
      </View>
      <Section title={`${q.data?.withdrawals.length ?? 0} solicitudes`}>
        {q.isLoading ? (
          <Loading />
        ) : q.data?.withdrawals.length ? (
          q.data.withdrawals.map((w) => (
            <Card key={w.id} style={{ gap: S.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt v="h2">{soles(w.amountCents)}</Txt>
                <Pill label={WITHDRAWAL_STATUS[w.status]?.label ?? w.status} tone={WITHDRAWAL_STATUS[w.status]?.tone ?? 'neutral'} />
              </View>
              <KV k="Anfitrión" v={titleCase(w.host.name)} />
              <KV k="Solicitada" v={dayLabel(w.requestedAt)} />
              {w.payout ? (
                <KV
                  k="Transferir a"
                  v={w.payout.kind === 'banco' ? `${w.payout.bank} CCI ${w.payout.cci}` : `Yape/Plin ${w.payout.wallet_phone}`}
                />
              ) : null}
              <KV k="Titular" v={w.payout?.holder ?? '—'} last />
              {w.reason ? <Txt v="small" color={C.danger}>{w.reason}</Txt> : null}
              {w.receiptUrl ? <Button title="Ver comprobante" size="sm" variant="outline" full={false} onPress={() => Linking.openURL(w.receiptUrl!)} /> : null}
              {rejectId === w.id ? (
                <View>
                  <Field label="Motivo" value={reason} onChangeText={setReason} placeholder="Datos de la cuenta incorrectos" />
                  <Button title="Rechazar" variant="danger" onPress={() => reject.mutate(w.id)} loading={reject.isPending} disabled={reason.trim().length < 5} />
                </View>
              ) : null}
              {w.status === 'solicitada' && rejectId !== w.id ? (
                <View style={{ flexDirection: 'row', gap: S.sm }}>
                  <Button title="Aprobar" size="md" full={false} onPress={() => approve.mutate(w.id)} style={{ flex: 1 }} />
                  <Button title="Rechazar" size="md" variant="danger" full={false} onPress={() => setRejectId(w.id)} style={{ flex: 1 }} />
                </View>
              ) : null}
              {w.status === 'aprobada' ? (
                <View style={{ gap: S.sm }}>
                  <Button title="Marcar pagada con comprobante" icon="image-outline" size="md" onPress={() => pay.mutate({ id: w.id, withReceipt: true })} loading={pay.isPending} />
                  <Button title="Marcar pagada sin comprobante" size="md" variant="ghost" onPress={() => pay.mutate({ id: w.id, withReceipt: false })} />
                  <Button title="Rechazar" size="sm" variant="danger" onPress={() => setRejectId(w.id)} />
                </View>
              ) : null}
            </Card>
          ))
        ) : (
          <Empty icon="cash-outline" title="Nada por aquí" />
        )}
      </Section>
    </Screen>
  );
}
