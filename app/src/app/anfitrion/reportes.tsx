import { useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { METHOD_LABELS, dateKey, soles } from '@/lib/format';
import type { HostSede } from '@/lib/host';
import { shareCsv, sharePdf } from '@/lib/exporter';
import { Button, Card, Chip, ChipRow, KV, Loading, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { C, F, R, S } from '@/theme';

interface Report {
  period: { from: string; to: string };
  reservations: { total: number; confirmadas: number; enCurso: number; finalizadas: number; canceladas: number };
  online: { grossCents: number; commissionCents: number; hostNetCents: number; refundsCents: number };
  onsite: { method: string; count: number; totalCents: number }[];
  lateFeesCents: number;
  flow: { entradas: number; salidas: number; sinReserva: number };
}

type Period = 'hoy' | '7' | '30' | 'mes';

function range(p: Period) {
  const today = dateKey(Date.now());
  if (p === 'hoy') return { from: today, to: today };
  if (p === 'mes') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: dateKey(Date.now() - (Number(p) - 1) * 86_400_000), to: today };
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: S.lg, gap: 2 }}>
      <Txt v="caption">{label}</Txt>
      <Txt v="h2">{value}</Txt>
    </View>
  );
}

export default function Reportes() {
  const [period, setPeriod] = useState<Period>('7');
  const [sedeId, setSedeId] = useState<string | null>(null);
  const sedes = useQuery({ queryKey: ['host-sedes'], queryFn: () => api<{ sedes: HostSede[] }>('/host/sedes') });
  const r = range(period);
  const params = new URLSearchParams({ from: r.from, to: r.to, ...(sedeId ? { sedeId } : {}) }).toString();
  const q = useQuery({ queryKey: ['report', params], queryFn: () => api<{ report: Report }>(`/host/reports?${params}`) });

  const csv = useMutation({
    mutationFn: async (kind: 'reservas' | 'entradas' | 'movimientos') => {
      const text = await api<string>(`/host/reports/export?kind=${kind}&${params}`, { text: true });
      await shareCsv(`parkeaya-${kind}-${r.from}-a-${r.to}.csv`, text);
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const pdf = useMutation({
    mutationFn: async () => {
      const rep = q.data!.report;
      const sede = sedes.data?.sedes.find((s) => s.id === sedeId)?.name ?? 'Todas las sedes';
      const row = (k: string, v: string) => `<tr><td>${k}</td><td style="text-align:right"><b>${v}</b></td></tr>`;
      const html = `<html><head><meta charset="utf-8"><style>body{font-family:Helvetica,Arial;padding:28px;color:#161A33}h1{color:#1C2470;margin:0}h2{font-size:15px;margin:22px 0 6px;color:#1C2470}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #E2E4EC;font-size:13px}.m{color:#5E6378;font-size:12px}</style></head><body>
<h1>ParkeaYa · Reporte del anfitrión</h1><p class="m">${sede}. Del ${rep.period.from} al ${rep.period.to}.</p>
<h2>Reservas</h2><table>${row('Total', String(rep.reservations.total))}${row('Confirmadas', String(rep.reservations.confirmadas))}${row('En curso', String(rep.reservations.enCurso))}${row('Finalizadas', String(rep.reservations.finalizadas))}${row('Canceladas', String(rep.reservations.canceladas))}</table>
<h2>Pagos en línea (Culqi)</h2><table>${row('Importe cobrado', soles(rep.online.grossCents))}${row('Para el anfitrión (90 %)', soles(rep.online.hostNetCents))}${row('Comisión ParkeaYa (10 %)', soles(rep.online.commissionCents))}${row('Devoluciones', soles(rep.online.refundsCents))}</table>
<h2>Cobros en sede</h2><table>${rep.onsite.map((o) => row(`${METHOD_LABELS[o.method] ?? o.method} (${o.count})`, soles(o.totalCents))).join('') || row('Sin cobros', soles(0))}${row('De ellos, por retraso', soles(rep.lateFeesCents))}</table>
<h2>Movimiento de vehículos</h2><table>${row('Entradas', String(rep.flow.entradas))}${row('Salidas', String(rep.flow.salidas))}${row('Sin reserva', String(rep.flow.sinReserva))}</table>
<p class="m">Generado el ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p></body></html>`;
      await sharePdf(html);
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  const rep = q.data?.report;
  const onsiteTotal = rep?.onsite.reduce((n, o) => n + o.totalCents, 0) ?? 0;
  return (
    <Screen>
      <TopBar title="Reportes" />
      <ChipRow>
        <Chip label="Hoy" selected={period === 'hoy'} onPress={() => setPeriod('hoy')} />
        <Chip label="7 días" selected={period === '7'} onPress={() => setPeriod('7')} />
        <Chip label="30 días" selected={period === '30'} onPress={() => setPeriod('30')} />
        <Chip label="Este mes" selected={period === 'mes'} onPress={() => setPeriod('mes')} />
      </ChipRow>
      <View style={{ height: S.sm }} />
      <ChipRow>
        <Chip label="Todas las sedes" selected={!sedeId} onPress={() => setSedeId(null)} />
        {(sedes.data?.sedes ?? []).map((s) => (
          <Chip key={s.id} label={s.name} selected={sedeId === s.id} onPress={() => setSedeId(s.id)} />
        ))}
      </ChipRow>
      {q.isLoading || !rep ? (
        <Loading />
      ) : (
        <>
          <Section title="Ingresos">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
              <Metric label="Cobrado en línea" value={soles(rep.online.grossCents)} />
              <Metric label="Para ti (90 %)" value={soles(rep.online.hostNetCents)} />
              <Metric label="Cobrado en sede" value={soles(onsiteTotal)} />
              <Metric label="Comisión ParkeaYa" value={soles(rep.online.commissionCents)} />
            </View>
          </Section>
          <Section title="Reservas">
            <Card>
              <KV k="Total" v={String(rep.reservations.total)} />
              <KV k="Confirmadas o en curso" v={String(rep.reservations.confirmadas + rep.reservations.enCurso)} />
              <KV k="Finalizadas" v={String(rep.reservations.finalizadas)} />
              <KV k="Canceladas" v={String(rep.reservations.canceladas)} />
              <KV k="Devoluciones" v={soles(rep.online.refundsCents)} last />
            </Card>
          </Section>
          <Section title="En la sede">
            <Card>
              <KV k="Entradas" v={String(rep.flow.entradas)} />
              <KV k="Salidas" v={String(rep.flow.salidas)} />
              <KV k="Sin reserva" v={String(rep.flow.sinReserva)} />
              {rep.onsite.map((o) => (
                <KV key={o.method} k={`${METHOD_LABELS[o.method] ?? o.method} (${o.count})`} v={soles(o.totalCents)} />
              ))}
              <KV k="Cobros por retraso" v={soles(rep.lateFeesCents)} last />
            </Card>
          </Section>
          <Section title="Exportar">
            <Txt v="small">El CSV se abre en Excel. El PDF resume este periodo.</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
              <Button title="Reservas (Excel)" icon="grid-outline" variant="outline" full={false} size="md" onPress={() => csv.mutate('reservas')} loading={csv.isPending && csv.variables === 'reservas'} />
              <Button title="Entradas (Excel)" icon="grid-outline" variant="outline" full={false} size="md" onPress={() => csv.mutate('entradas')} loading={csv.isPending && csv.variables === 'entradas'} />
              <Button title="Movimientos (Excel)" icon="grid-outline" variant="outline" full={false} size="md" onPress={() => csv.mutate('movimientos')} loading={csv.isPending && csv.variables === 'movimientos'} />
            </View>
            <Button title="Exportar PDF" icon="document-outline" variant="dark" onPress={() => pdf.mutate()} loading={pdf.isPending} />
          </Section>
          <Txt v="caption" style={{ marginTop: S.lg, fontFamily: F.body }}>
            Los importes en línea corresponden a reservas cuyo ingreso cae en el periodo.
          </Txt>
        </>
      )}
    </Screen>
  );
}
