import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { Banner, Button, Field, Loading, Screen, Section, Segmented, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';

interface Payout {
  kind: 'banco' | 'billetera';
  bank: string | null;
  accountNumber: string | null;
  cci: string | null;
  walletPhone: string | null;
  holder: string;
}

export default function MetodoCobro() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['finance'], queryFn: () => api<{ payoutMethod: Payout | null }>('/host/finance') });
  const [kind, setKind] = useState<'banco' | 'billetera'>('billetera');
  const [bank, setBank] = useState('');
  const [account, setAccount] = useState('');
  const [cci, setCci] = useState('');
  const [wallet, setWallet] = useState('');
  const [holder, setHolder] = useState('');

  useEffect(() => {
    const p = q.data?.payoutMethod;
    if (!p) return;
    setKind(p.kind);
    setBank(p.bank ?? '');
    setAccount(p.accountNumber ?? '');
    setCci(p.cci ?? '');
    setWallet(p.walletPhone ?? '');
    setHolder(p.holder);
  }, [q.data]);

  const save = useMutation({
    mutationFn: () =>
      api('/host/payout-method', {
        method: 'PUT',
        body: kind === 'banco' ? { kind, bank, accountNumber: account, cci, holder } : { kind, walletPhone: wallet, holder },
      }),
    onSuccess: () => {
      toast('Método de cobro guardado');
      qc.invalidateQueries({ queryKey: ['finance'] });
      router.back();
    },
  });

  if (q.isLoading) return <Loading />;
  return (
    <Screen>
      <TopBar title="Método de cobro" />
      <Txt v="small">Aquí transferimos tus liquidaciones. Revisa bien los datos: el titular debe coincidir con la cuenta.</Txt>
      <Section title="Tipo">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { key: 'billetera', label: 'Yape / Plin' },
            { key: 'banco', label: 'Cuenta bancaria' },
          ]}
        />
      </Section>
      <Section title="Datos">
        {kind === 'banco' ? (
          <>
            <Field label="Banco" value={bank} onChangeText={setBank} placeholder="BCP, Interbank, BBVA, Caja Huancayo…" />
            <Field label="Número de cuenta" value={account} onChangeText={(v) => setAccount(v.replace(/\D/g, ''))} keyboardType="number-pad" />
            <Field label="CCI (20 dígitos)" value={cci} onChangeText={(v) => setCci(v.replace(/\D/g, '').slice(0, 20))} keyboardType="number-pad" />
          </>
        ) : (
          <Field label="Celular de la billetera" value={wallet} onChangeText={(v) => setWallet(v.replace(/\D/g, '').slice(0, 9))} keyboardType="phone-pad" />
        )}
        <Field label="Titular" value={holder} onChangeText={setHolder} placeholder="Nombre completo del titular" />
        {save.isError ? <Banner tone="bad" title={errorMessage(save.error)} /> : null}
        <Button title="Guardar" onPress={() => save.mutate()} loading={save.isPending} disabled={!holder} />
      </Section>
    </Screen>
  );
}
