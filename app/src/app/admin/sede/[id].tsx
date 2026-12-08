import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { img } from '../../../lib/images';
import { api, errorMessage } from '@/lib/api';
import { FEATURE_LABELS, soles, titleCase } from '@/lib/format';
import type { SedeDetail } from '@/lib/types';
import { Banner, Button, Card, Field, KV, Loading, Pill, Screen, Section, TopBar, Txt } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { R, S } from '@/theme';

interface AdminDetail {
  sede: SedeDetail;
  rejectionReason: string | null;
  receipts: { id: string; url: string }[];
  host: { nombres: string; apellido_paterno: string; apellido_materno: string; dni: string; phone: string | null; email: string; dniVerified: boolean } | null;
}

export default function AdminSede() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-sede', id], queryFn: () => api<AdminDetail>(`/admin/sedes/${id}`) });
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const after = (msg: string) => {
    toast(msg);
    qc.invalidateQueries({ queryKey: ['admin-sedes'] });
    qc.invalidateQueries({ queryKey: ['admin-summary'] });
    router.back();
  };
  const approve = useMutation({ mutationFn: () => api(`/admin/sedes/${id}/approve`, { method: 'POST' }), onSuccess: () => after('Sede aprobada y publicada') });
  const reject = useMutation({ mutationFn: () => api(`/admin/sedes/${id}/reject`, { body: { reason } }), onSuccess: () => after('Se notificó al anfitrión') });

  if (q.isLoading || !q.data) return <Loading />;
  const { sede, receipts, host } = q.data;
  return (
    <Screen>
      <TopBar title={sede.name} subtitle={sede.address} right={<Pill label={sede.status} tone={sede.status === 'aprobada' ? 'ok' : sede.status === 'pendiente' ? 'warn' : 'bad'} />} />
      {sede.photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm }}>
          {sede.photos.map((p) => (
            <Image key={p.id} {...img(p.url)} style={{ width: 220, height: 150, borderRadius: R.card }} contentFit="cover" />
          ))}
        </ScrollView>
      ) : (
        <Banner tone="warn" title="Sin fotos" text="No se puede aprobar hasta que el anfitrión suba al menos una foto." />
      )}

      <Section title="Anfitrión">
        <Card>
          <KV k="Nombre" v={host ? titleCase(`${host.nombres} ${host.apellido_paterno} ${host.apellido_materno}`) : '—'} />
          <KV k="DNI" v={host ? `${host.dni}${host.dniVerified ? ' (RENIEC)' : ' (sin validar)'}` : '—'} />
          <KV k="Correo" v={host?.email ?? '—'} />
          <KV k="Celular" v={host?.phone ?? '—'} last />
        </Card>
        {host?.phone ? <Button title="Escribir por WhatsApp" icon="logo-whatsapp" variant="outline" onPress={() => Linking.openURL(`https://wa.me/51${host.phone}`)} /> : null}
      </Section>

      <Section title="Recibo de servicio">
        {receipts.length ? (
          receipts.map((r) => <Image key={r.id} {...img(r.url)} style={{ width: '100%', height: 260, borderRadius: R.card }} contentFit="contain" />)
        ) : (
          <Txt v="small">El anfitrión no adjuntó recibo (es opcional).</Txt>
        )}
      </Section>

      <Section title="Configuración">
        <Card>
          {sede.tipos.map((t) => (
            <KV key={t.vehicleTypeId} k={`${t.name}: ${t.capacity} espacios`} v={`${soles(t.priceHourCents, true)}/h`} />
          ))}
          <KV k="Horario" v={sede.scheduleSummary.map((x) => `${x.day} ${x.hours}`).join('; ')} />
          <KV k="Características" v={sede.features.map((f) => FEATURE_LABELS[f] ?? f).join(', ') || '—'} last />
        </Card>
        <Txt v="caption">
          Ubicación: {sede.lat.toFixed(5)}, {sede.lng.toFixed(5)}
        </Txt>
        <Button title="Ver en el mapa" variant="ghost" onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${sede.lat},${sede.lng}`)} />
      </Section>

      {sede.status === 'pendiente' ? (
        <View style={{ gap: S.sm, marginTop: S.xl }}>
          {approve.isError ? <Banner tone="bad" title={errorMessage(approve.error)} /> : null}
          {rejecting ? (
            <Card>
              <Field label="Motivo del rechazo" value={reason} onChangeText={setReason} multiline placeholder="Ej.: las fotos no muestran la entrada; la dirección no coincide con el recibo." style={{ minHeight: 70, textAlignVertical: 'top' }} />
              {reject.isError ? <Banner tone="bad" title={errorMessage(reject.error)} /> : null}
              <Button title="Enviar rechazo" variant="danger" onPress={() => reject.mutate()} loading={reject.isPending} disabled={reason.trim().length < 5} />
            </Card>
          ) : (
            <>
              <Button title="Aprobar y publicar" icon="checkmark-circle" onPress={() => approve.mutate()} loading={approve.isPending} disabled={!sede.photos.length} />
              <Button title="Pedir cambios" variant="danger" onPress={() => setRejecting(true)} />
            </>
          )}
        </View>
      ) : null}
    </Screen>
  );
}
