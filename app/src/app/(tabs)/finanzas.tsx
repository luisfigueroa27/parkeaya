import { useState } from 'react';
import { Linking, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { dayLabel, soles } from '@/lib/format';
import { LEDGER_LABELS, WITHDRAWAL_STATUS } from '@/lib/host';
import { Banner, Button, Card, Empty, Field, KV, Loading, Pill, Screen, Section, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { C, F, R, S } from '@/theme';

interface Finance {
  availableCents: number;
  pendingCents: number;
  earnedCents: number;
  commissionsCents: number;
  refundsCents: number;
  minWithdrawalCents: number;
  payoutMethod: { kind: string; bank: string | null; accountNumber: string | null; walletPhone: string | null; holder: string } | null;
  movements: { id: string; kind: string; amountCents: number; availableAt: number; createdAt: number; reservationCode: string | null; sedeName: string | null }[];
}

interface Withdrawal {
  id: string;
  amountCents: number;
  status: string;
  reason: string | null;
  requestedAt: number;
  paidAt: number | null;
  receiptUrl: string | null;
}

export default function Finanzas() {
  const qc = useQueryClient();
  const f = useQuery({ queryKey: ['finance'], queryFn: () => api<Finance>('/host/finance') });
  const w = useQuery({ queryKey: ['withdrawals'], queryFn: () => api<{ withdrawals: Withdrawal[] }>('/host/withdrawals') });
  const [amount, setAmount] = useState('');

  const request = useMutation({
    mutationFn: () => api('/host/withdrawals', { body: { amountCents: Math.round(Number(amount.replace(',', '.')) * 100) } }),
    onSuccess: () => {
      toast('Solicitud enviada. Plazo estimado: 1 a 2 días hábiles.');
      setAmount('');
      qc.invalidateQueries({ queryKey: ['finance'] });
      qc.invalidateQueries({ queryKey: ['withdrawals'] });
    },
  });

  if (f.isLoading) return <Loading />;
  const d = f.data;
  return (
    <Screen refreshControl={<RefreshControl refreshing={f.isRefetching} onRefresh={() => { f.refetch(); w.refetch(); }} tintColor={C.anil} />}>
      <View style={{ paddingTop: S.lg }}>
        <Txt v="hero">Finanzas</Txt>
      </View>
      {d ? (
        <>
          <View style={{ backgroundColor: C.anil, borderRadius: R.sheet, padding: S.xl, marginTop: S.lg, gap: S.sm }}>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontFamily: F.bodySemi, fontSize: 13 }}>Disponible para retirar</Text>
            <Text style={{ color: '#fff', fontFamily: F.displayHeavy, fontSize: 40, letterSpacing: -1 }}>{soles(d.availableCents)}</Text>
            <Text style={{ color: C.retama, fontFamily: F.bodySemi, fontSize: 14 }}>{soles(d.pendingCents)} se liberan al terminar las reservas</Text>
          </View>

          <Section title="Solicitar liquidación">
            <Card style={{ gap: S.sm }}>
              {d.payoutMethod ? (
                <KV k="Se transfiere a" v={d.payoutMethod.kind === 'banco' ? `${d.payoutMethod.bank} ****${(d.payoutMethod.accountNumber ?? '').slice(-4)}` : `Billetera ${d.payoutMethod.walletPhone}`} />
              ) : (
                <Banner tone="warn" title="Registra tu método de cobro" text="Lo necesitamos para transferirte." />
              )}
              <Field label="Monto (S/)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="100.00" hint={`Mínimo ${soles(d.minWithdrawalCents, true)}.`} />
              {request.isError ? <Banner tone="bad" title={errorMessage(request.error)} /> : null}
              <Button title="Solicitar retiro" onPress={() => request.mutate()} loading={request.isPending} disabled={!d.payoutMethod || !amount} />
              <Button title={d.payoutMethod ? 'Cambiar método de cobro' : 'Registrar método de cobro'} variant="ghost" onPress={() => router.push('/anfitrion/cobro')} />
            </Card>
          </Section>

          <Section title="Resumen">
            <Card>
              <KV k="Ganado por reservas" v={soles(d.earnedCents)} />
              <KV k="Comisión ParkeaYa (10 %)" v={soles(d.commissionsCents)} />
              <KV k="Devuelto a conductores" v={soles(d.refundsCents)} last />
            </Card>
          </Section>

          <Section title="Liquidaciones">
            {w.data?.withdrawals.length ? (
              w.data.withdrawals.map((x) => {
                const st = WITHDRAWAL_STATUS[x.status] ?? { label: x.status, tone: 'neutral' as const };
                return (
                  <Card key={x.id} style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Txt v="h3">{soles(x.amountCents)}</Txt>
                      <Pill label={st.label} tone={st.tone} />
                    </View>
                    <Txt v="caption">Solicitada {dayLabel(x.requestedAt)}{x.paidAt ? `, pagada ${dayLabel(x.paidAt)}` : ''}</Txt>
                    {x.reason ? <Txt v="small" color={C.danger}>{x.reason}</Txt> : null}
                    {x.receiptUrl ? <Button title="Ver comprobante" size="sm" variant="outline" full={false} onPress={() => Linking.openURL(x.receiptUrl!)} /> : null}
                  </Card>
                );
              })
            ) : (
              <Txt v="small">Aún no solicitas liquidaciones.</Txt>
            )}
          </Section>

          <Section title="Movimientos">
            {d.movements.length ? (
              <Card padded={false}>
                {d.movements.map((m, i) => (
                  <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.lg, borderBottomWidth: i === d.movements.length - 1 ? 0 : 1, borderColor: C.line }}>
                    <View style={{ flex: 1 }}>
                      <Txt v="bodyStrong">{LEDGER_LABELS[m.kind] ?? m.kind}</Txt>
                      <Txt v="caption">
                        {[m.reservationCode, m.sedeName, dayLabel(m.createdAt)].filter(Boolean).join(', ')}
                        {m.availableAt > Date.now() ? `. Disponible ${dayLabel(m.availableAt)}` : ''}
                      </Txt>
                    </View>
                    <Txt v="bodyStrong" color={m.amountCents < 0 ? C.danger : C.libre}>
                      {m.amountCents < 0 ? '−' : '+'}
                      {soles(Math.abs(m.amountCents))}
                    </Txt>
                  </View>
                ))}
              </Card>
            ) : (
              <Empty icon="wallet-outline" title="Sin movimientos aún" text="Cuando un conductor pague una reserva en tus sedes verás aquí tu 90 %." />
            )}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
