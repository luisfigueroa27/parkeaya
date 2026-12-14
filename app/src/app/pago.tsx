import { useRef } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { WebPanel } from '@/components/WebPanel';
import { alertDialog, toast } from '@/components/Dialog';
import { useConfig } from '@/lib/hooks';
import { IconButton, Txt } from '@/components/ui';
import { C, S } from '@/theme';

/**
 * Pago con Culqi: la página de checkout la sirve el Worker y Culqi tokeniza la tarjeta o Yape.
 * La app solo recibe el resultado (pagado, vencido o cerrado).
 */
export default function Pago() {
  const { url, reservationId, kind } = useLocalSearchParams<{ url: string; reservationId: string; kind?: string }>();
  const qc = useQueryClient();
  const holdMinutes = useConfig().data?.rules.holdMinutes ?? 5;
  const done = useRef(false);

  const finish = (path: 'ok' | 'closed' | 'expired') => {
    if (done.current) return;
    done.current = true;
    qc.invalidateQueries({ queryKey: ['reservations'] });
    qc.invalidateQueries({ queryKey: ['reservation', reservationId] });
    if (path === 'ok') {
      toast(kind === 'ampliacion' ? 'Ampliación pagada' : '¡Reserva confirmada!');
      router.replace({ pathname: '/reserva/[id]', params: { id: reservationId, nuevo: kind === 'ampliacion' ? undefined : '1' } });
    } else if (path === 'expired') {
      alertDialog('Se liberó tu espacio', `Pasaron los ${holdMinutes} minutos de retención. Puedes volver a reservar.`);
      router.replace({ pathname: '/reserva/[id]', params: { id: reservationId } });
    } else {
      router.replace({ pathname: '/reserva/[id]', params: { id: reservationId } });
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.piedra }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingHorizontal: S.lg, paddingVertical: S.sm }}>
        <IconButton icon="close" label="Cerrar pago" onPress={() => finish('closed')} />
        <View style={{ flex: 1 }}>
          <Txt v="h3">Pago seguro</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="lock-closed" size={12} color={C.libre} />
            <Txt v="caption">Procesado por Culqi</Txt>
          </View>
        </View>
      </View>
      {url ? (
        <WebPanel
          url={url}
          onMessage={(m) => {
            if (m.type === 'paid') finish('ok');
            else if (m.type === 'expired') finish('expired');
            else if (m.type === 'closed') finish('closed');
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
