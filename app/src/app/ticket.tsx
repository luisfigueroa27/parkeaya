import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTicket } from '@/lib/ticketStore';
import { printHtml } from '@/lib/exporter';
import { Button, Empty, Screen, TopBar } from '@/components/ui';
import { toast } from '@/components/Dialog';
import { C, F, R, S } from '@/theme';

export default function TicketScreen() {
  const ticket = useTicket((s) => s.ticket);
  if (!ticket) return <Screen><TopBar title="Ticket" /><Empty title="No hay ticket" /></Screen>;
  const lines = ticket.shareText.split('\n').slice(2).map((l) => {
    const i = l.indexOf(': ');
    return [l.slice(0, i), l.slice(i + 2)] as const;
  });
  return (
    <Screen edges={['top', 'bottom']}>
      <TopBar title={ticket.kind === 'entrada' ? 'Ticket de entrada' : 'Ticket de salida'} onBack={() => router.back()} />
      <View style={{ backgroundColor: C.surface, borderRadius: R.card, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.lleno, padding: S.xl, gap: 2 }}>
        <Text style={{ fontFamily: F.displayHeavy, fontSize: 22, color: C.anil }}>ParkeaYa</Text>
        <Text style={{ fontFamily: F.displayHeavy, fontSize: 26, color: C.ink, textAlign: 'center', marginVertical: S.md, letterSpacing: 1 }}>
          {ticket.kind === 'entrada' ? 'ENTRADA' : 'SALIDA'}
        </Text>
        {lines.map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderColor: C.line, borderStyle: 'dotted' }}>
            <Text style={{ fontFamily: F.body, color: C.muted, fontSize: 14 }}>{k}</Text>
            <Text style={{ fontFamily: F.bodyBold, color: C.ink, fontSize: 14 }}>{v}</Text>
          </View>
        ))}
      </View>
      <View style={{ gap: S.sm, marginTop: S.xl }}>
        <Button title="Imprimir" icon="print-outline" variant="dark" onPress={() => printHtml(ticket.html).catch(() => toast('No se pudo imprimir', 'bad'))} />
        <Button title="Enviar por WhatsApp" icon="logo-whatsapp" variant="outline" onPress={() => Linking.openURL(ticket.whatsappUrl)} />
        <Button title="Listo" variant="ghost" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
