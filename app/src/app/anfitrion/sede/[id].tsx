import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { img } from '../../../lib/images';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { HUAMANGA, useUserLocation } from '@/lib/hooks';
import { FEATURE_LABELS, METHOD_LABELS } from '@/lib/format';
import { SEDE_STATUS, type HostSede, type HostTipo } from '@/lib/host';
import { pickAndUpload } from '@/lib/upload';
import type { Schedule } from '@/lib/types';
import { Banner, Button, Card, Chip, ChipRow, Field, IconButton, Loading, Pill, Screen, Section, Segmented, StickyFooter, SwitchRow, TopBar, Txt } from '@/components/ui';
import { LeafletMap, type LeafletMapHandle } from '@/components/map/LeafletMap';
import { confirmDialog, toast } from '@/components/Dialog';
import { C, R, S } from '@/theme';

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const DEFAULT_SCHEDULE: Schedule = { is24h: false, days: Array.from({ length: 7 }, () => ({ open: '07:00', close: '22:00', closed: false })) };

type TipoForm = { vehicleTypeId: string; name: string; accepted: boolean; capacity: string; hour: string; day: string; late: string };

const toCents = (s: string) => Math.round(Number((s || '0').replace(',', '.')) * 100);
const fromCents = (c: number) => (c ? (c / 100).toFixed(2).replace(/\.00$/, '') : '');

export default function SedeForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'nueva';
  const qc = useQueryClient();
  const loc = useUserLocation();
  const map = useRef<LeafletMapHandle>(null);
  const sedeQ = useQuery({ queryKey: ['host-sede', id], queryFn: () => api<{ sede: HostSede }>(`/host/sedes/${id}`), enabled: !isNew });
  const typesQ = useQuery({ queryKey: ['host-vehicle-types'], queryFn: () => api<{ vehicleTypes: { id: string; name: string; custom: boolean; active: boolean }[] }>('/host/vehicle-types') });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('Ayacucho');
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [schedule, setSchedule] = useState<Schedule>(DEFAULT_SCHEDULE);
  const [overnight, setOvernight] = useState(false);
  const [modes, setModes] = useState<'hora' | 'dia' | 'ambas'>('ambas');
  const [methods, setMethods] = useState<string[]>(['efectivo', 'yape']);
  const [features, setFeatures] = useState<string[]>([]);
  const [tipos, setTipos] = useState<TipoForm[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Carga inicial del formulario
  useEffect(() => {
    if (loaded || !typesQ.data || (!isNew && !sedeQ.data)) return;
    const s = sedeQ.data?.sede;
    const existing = new Map<string, HostTipo>((s?.tipos ?? []).map((t) => [t.vehicleTypeId, t]));
    setTipos(
      typesQ.data.vehicleTypes
        .filter((t) => t.active || existing.has(t.id))
        .map((t) => {
          const e = existing.get(t.id);
          return {
            vehicleTypeId: t.id,
            name: t.name,
            accepted: e ? e.accepted : isNew && t.id === 'vt_auto',
            capacity: e ? String(e.capacityGeneral) : '',
            hour: e ? fromCents(e.priceHourCents) : '',
            day: e ? fromCents(e.priceDayCents) : '',
            late: e ? fromCents(e.lateFeeHourCents) : '',
          };
        }),
    );
    if (s) {
      setName(s.name);
      setDescription(s.description);
      setAddress(s.address);
      setDistrict(s.district);
      setPoint({ lat: s.lat, lng: s.lng });
      setSchedule(s.schedule);
      setOvernight(s.allowsOvernight);
      setModes(s.modes);
      setMethods(s.onsiteMethods);
      setFeatures(s.features);
    }
    setLoaded(true);
  }, [typesQ.data, sedeQ.data, loaded, isNew]);

  const sede = sedeQ.data?.sede;
  const center = point ?? loc.coords ?? HUAMANGA;

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        description: description.trim(),
        address: address.trim(),
        district: district.trim(),
        lat: (point ?? center).lat,
        lng: (point ?? center).lng,
        schedule,
        allowsOvernight: overnight,
        modes,
        onsiteMethods: methods,
        features,
        tipos: tipos.map((t) => ({
          vehicleTypeId: t.vehicleTypeId,
          accepted: t.accepted,
          capacityGeneral: Math.max(0, Math.floor(Number(t.capacity) || 0)),
          priceHourCents: toCents(t.hour),
          priceDayCents: modes === 'hora' ? toCents(t.hour) * 8 : toCents(t.day),
          lateFeeHourCents: t.late ? toCents(t.late) : toCents(t.hour),
        })),
      };
      return isNew ? api<{ sede: HostSede; autoApproved: boolean }>('/host/sedes', { body }) : api<{ sede: HostSede }>(`/host/sedes/${id}`, { method: 'PUT', body });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['host-sedes'] });
      qc.setQueryData(['host-sede', r.sede.id], { sede: r.sede });
      if (isNew) {
        toast('autoApproved' in r && r.autoApproved ? 'Sede publicada' : 'Sede creada. Ahora sube sus fotos.');
        router.replace(`/anfitrion/sede/${r.sede.id}`);
      } else toast('Cambios guardados');
    },
  });

  const upload = useMutation({
    mutationFn: (kind: 'foto' | 'recibo') => pickAndUpload(`/host/sedes/${id}/files?kind=${kind}`),
    onSuccess: (r) => {
      if (r) {
        toast('Imagen subida');
        qc.invalidateQueries({ queryKey: ['host-sede', id] });
        qc.invalidateQueries({ queryKey: ['host-sedes'] });
      }
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const removeFile = useMutation({
    mutationFn: (fileId: string) => api(`/host/sedes/${id}/files/${fileId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['host-sede', id] }),
    onError: (e) => toast(errorMessage(e), 'bad'),
  });
  const resubmit = useMutation({
    mutationFn: () => api(`/host/sedes/${id}/submit`, { method: 'POST' }),
    onSuccess: () => {
      toast('Enviamos tu sede a revisión');
      qc.invalidateQueries({ queryKey: ['host-sede', id] });
      qc.invalidateQueries({ queryKey: ['host-sedes'] });
    },
    onError: (e) => toast(errorMessage(e), 'bad'),
  });

  if (!loaded) return <Loading />;

  const setDay = (i: number, patch: Partial<Schedule['days'][number]>) =>
    setSchedule((s) => ({ ...s, days: s.days.map((d, j) => (j === i ? { ...d, ...patch } : d)) }));
  const setTipo = (i: number, patch: Partial<TipoForm>) => setTipos((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const valid = name.trim().length >= 3 && address.trim().length >= 5 && tipos.some((t) => t.accepted && toCents(t.hour) > 0) && methods.length > 0;

  return (
    <Screen
      footer={
        <StickyFooter>
          {save.isError ? <Txt v="small" color={C.danger}>{errorMessage(save.error)}</Txt> : null}
          <Button title={isNew ? 'Crear sede' : 'Guardar cambios'} onPress={() => save.mutate()} loading={save.isPending} disabled={!valid} />
        </StickyFooter>
      }
    >
      <TopBar title={isNew ? 'Nueva sede' : name || 'Sede'} right={sede ? <Pill label={SEDE_STATUS[sede.status].label} tone={SEDE_STATUS[sede.status].tone} /> : undefined} />

      {isNew ? <Banner tone="info" title="Tu primera sede pasa por revisión" text="Después de crearla, sube fotos del estacionamiento. Un administrador la aprueba y aparece en el mapa. Las siguientes sedes se publican al instante." /> : null}
      {sede?.status === 'rechazada' ? (
        <Banner tone="bad" title="Tu sede necesita cambios" text={sede.rejectionReason ?? ''} action={<Button title="Reenviar a revisión" size="sm" variant="dark" full={false} loading={resubmit.isPending} onPress={() => resubmit.mutate()} />} />
      ) : null}
      {sede?.status === 'pendiente' ? <Banner tone="warn" title="En revisión" text={sede.photos.length ? 'Te avisaremos cuando la aprueben.' : 'Sube al menos una foto para que podamos revisarla.'} /> : null}

      <Section title="Datos de la cochera">
        <View>
          <Field label="Nombre" value={name} onChangeText={setName} placeholder="Cochera Plaza Mayor" maxLength={80} />
          <Field label="Dirección" value={address} onChangeText={setAddress} placeholder="Jr. 28 de Julio 145, Huamanga" maxLength={160} />
          <Field label="Distrito" value={district} onChangeText={setDistrict} placeholder="Ayacucho" maxLength={60} />
          <Field label="Descripción" value={description} onChangeText={setDescription} placeholder="Techado, vigilancia, cómo ingresar…" multiline maxLength={600} style={{ minHeight: 80, textAlignVertical: 'top' }} />
        </View>
      </Section>

      <Section title="Ubicación" action={<Chip label="Mi ubicación" icon="locate" onPress={() => loc.coords && (setPoint(loc.coords), map.current?.send({ type: 'pick', ...loc.coords }))} />}>
        <Txt v="small">Mueve el mapa hasta que el pin quede sobre la entrada.</Txt>
        <View style={{ height: 240, borderRadius: R.card, overflow: 'hidden', borderWidth: 1, borderColor: C.line }}>
          <LeafletMap ref={map} initial={{ ...center, zoom: 17 }} pickMode onEvent={(e) => e.type === 'moved' && setPoint({ lat: e.lat, lng: e.lng })} />
        </View>
        <Txt v="caption">
          {(point ?? center).lat.toFixed(5)}, {(point ?? center).lng.toFixed(5)}
        </Txt>
      </Section>

      <Section title="Horario de atención">
        <Card style={{ gap: S.sm }}>
          <SwitchRow label="Abierto 24 horas" value={schedule.is24h} onChange={(v) => setSchedule((s) => ({ ...s, is24h: v }))} />
          {!schedule.is24h
            ? ORDER.map((i) => {
                const d = schedule.days[i]!;
                return (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: S.sm }}>
                    <Txt v="smallStrong" style={{ width: 84 }}>
                      {DAYS[i]}
                    </Txt>
                    {d.closed ? (
                      <Txt v="small" style={{ flex: 1 }}>
                        Cerrado
                      </Txt>
                    ) : (
                      <View style={{ flex: 1, flexDirection: 'row', gap: S.sm }}>
                        <View style={{ flex: 1 }}>
                          <Field value={d.open} onChangeText={(v) => setDay(i, { open: v })} placeholder="07:00" maxLength={5} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Field value={d.close} onChangeText={(v) => setDay(i, { close: v })} placeholder="22:00" maxLength={5} />
                        </View>
                      </View>
                    )}
                    <IconButton icon={d.closed ? 'add-circle-outline' : 'close-circle-outline'} label={d.closed ? 'Abrir este día' : 'Cerrar este día'} tone="clear" size={34} onPress={() => setDay(i, { closed: !d.closed })} />
                  </View>
                );
              })
            : null}
          {!schedule.is24h ? (
            <Pressable onPress={() => setSchedule((s) => ({ ...s, days: s.days.map(() => ({ ...s.days[1]! })) }))}>
              <Txt v="smallStrong" color={C.anil}>
                Copiar el horario del lunes a todos los días
              </Txt>
            </Pressable>
          ) : null}
          <SwitchRow label="Permitir dejar el vehículo de noche" hint="El vehículo puede quedarse entre el cierre y la apertura del día siguiente." value={overnight} onChange={setOvernight} />
        </Card>
      </Section>

      <Section title="Modalidad de reserva">
        <Segmented
          value={modes}
          onChange={setModes}
          options={[
            { key: 'hora', label: 'Por horas' },
            { key: 'dia', label: 'Por días' },
            { key: 'ambas', label: 'Ambas' },
          ]}
        />
      </Section>

      <Section title="Vehículos, capacidad y tarifas" action={<Chip label="Tipos" icon="pricetags-outline" onPress={() => router.push('/anfitrion/tipos')} />}>
        <Txt v="small">La capacidad general es para espacios sin número. Los espacios numerados se agregan aparte y no se suman dos veces.</Txt>
        {tipos.map((t, i) => (
          <Card key={t.vehicleTypeId} style={{ gap: S.sm, opacity: t.accepted ? 1 : 0.7 }}>
            <SwitchRow label={t.name} value={t.accepted} onChange={(v) => setTipo(i, { accepted: v })} />
            {t.accepted ? (
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Field label="Capacidad" value={t.capacity} onChangeText={(v) => setTipo(i, { capacity: v.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="10" />
                </View>
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Field label="S/ por hora" value={t.hour} onChangeText={(v) => setTipo(i, { hour: v })} keyboardType="decimal-pad" placeholder="4.00" />
                </View>
                {modes !== 'hora' ? (
                  <View style={{ flexGrow: 1, flexBasis: 120 }}>
                    <Field label="S/ por día" value={t.day} onChangeText={(v) => setTipo(i, { day: v })} keyboardType="decimal-pad" placeholder="25.00" />
                  </View>
                ) : null}
                <View style={{ flexGrow: 1, flexBasis: 120 }}>
                  <Field label="S/ retraso por hora" value={t.late} onChangeText={(v) => setTipo(i, { late: v })} keyboardType="decimal-pad" placeholder="5.00" />
                </View>
              </View>
            ) : null}
          </Card>
        ))}
        {!isNew ? (
          <Card onPress={() => router.push(`/anfitrion/espacios/${id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
            <Ionicons name="grid-outline" size={22} color={C.anil} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyStrong">Espacios numerados</Txt>
              <Txt v="caption">{sede?.spacesCount ? `${sede.spacesCount} registrados` : 'Opcional: A-01, A-02…'}</Txt>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.faint} />
          </Card>
        ) : null}
      </Section>

      <Section title="Cobros en la sede">
        <Txt v="small">Para vehículos sin reserva o cobros por retraso.</Txt>
        <ChipRow scroll={false}>
          {Object.entries(METHOD_LABELS).map(([k, l]) => (
            <Chip key={k} label={l} selected={methods.includes(k)} onPress={() => setMethods(toggle(methods, k))} />
          ))}
        </ChipRow>
      </Section>

      <Section title="Características">
        <ChipRow scroll={false}>
          {Object.entries(FEATURE_LABELS).map(([k, l]) => (
            <Chip key={k} label={l} selected={features.includes(k)} onPress={() => setFeatures(toggle(features, k))} />
          ))}
        </ChipRow>
      </Section>

      {!isNew && sede ? (
        <>
          <Section title="Fotos" action={<Chip label="Subir foto" icon="camera-outline" onPress={() => upload.mutate('foto')} disabled={upload.isPending} />}>
            {sede.photos.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
                {sede.photos.map((p) => (
                  <View key={p.id}>
                    <Image {...img(p.url)} style={{ width: 104, height: 84, borderRadius: R.tile }} contentFit="cover" />
                    <View style={{ position: 'absolute', top: 4, right: 4 }}>
                      <IconButton
                        icon="trash-outline"
                        label="Eliminar foto"
                        size={30}
                        onPress={async () => (await confirmDialog({ title: '¿Eliminar esta foto?', destructive: true, confirmText: 'Eliminar' })) && removeFile.mutate(p.id)}
                      />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Txt v="small">Sube fotos de la entrada y de los espacios (JPG, PNG o WEBP, máximo 5 MB).</Txt>
            )}
          </Section>
          <Section title="Recibo de luz o agua (opcional)" action={<Chip label="Subir recibo" icon="document-outline" onPress={() => upload.mutate('recibo')} disabled={upload.isPending} />}>
            <Txt v="small">Nos ayuda a confirmar la dirección. Solo lo ve el equipo de ParkeaYa.</Txt>
            {sede.receipts.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
                <Image {...img(r.url)} style={{ width: 64, height: 64, borderRadius: R.tile }} contentFit="cover" />
                <Button title="Quitar" size="sm" variant="outline" full={false} onPress={() => removeFile.mutate(r.id)} />
              </View>
            ))}
          </Section>
        </>
      ) : null}
    </Screen>
  );
}
