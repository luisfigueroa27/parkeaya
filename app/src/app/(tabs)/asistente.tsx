import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useUserLocation } from '@/lib/hooks';
import type { SedeCard } from '@/lib/types';
import { KeyboardSafe, Txt } from '@/components/ui';
import { ParkingCard } from '@/components/ParkingCard';
import { C, F, R, S } from '@/theme';

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sedes?: SedeCard[];
  error?: boolean;
}

const SUGGESTIONS = [
  '¿Cuál es la cochera más barata cerca de mí?',
  'Busco cochera para moto con espacio ahora',
  '¿Qué pasa si cancelo mi reserva?',
  '¿Hasta cuándo puedo ampliar mi tiempo?',
];

export default function Asistente() {
  const loc = useUserLocation();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const list = useRef<FlatList<Msg>>(null);

  // Al abrir el teclado, la conversación baja hasta el último mensaje para que se vea lo que se escribe
  useEffect(() => {
    const sub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60),
    );
    return () => sub.remove();
  }, []);

  const ask = useMutation({
    mutationFn: (history: Msg[]) =>
      api<{ reply: string; sedes: SedeCard[] }>('/chat', {
        body: {
          messages: history.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
          ...(loc.coords ? { location: loc.coords } : {}),
        },
      }),
    onSuccess: (r) => setMessages((m) => [...m, { id: String(Date.now()), role: 'assistant', content: r.reply, sedes: r.sedes }]),
    onError: (e) => setMessages((m) => [...m, { id: String(Date.now()), role: 'assistant', content: errorMessage(e), error: true }]),
  });

  const send = (value: string) => {
    const v = value.trim();
    if (!v || ask.isPending) return;
    const next = [...messages, { id: String(Date.now()), role: 'user' as const, content: v }];
    setMessages(next);
    setText('');
    ask.mutate(next.slice(-10));
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.piedra }}>
      <KeyboardSafe>
        <View style={{ paddingHorizontal: S.xl, paddingTop: S.lg, paddingBottom: S.md, flexDirection: 'row', gap: S.md, alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.anil, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={22} color={C.retama} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="h2">Parki</Txt>
            <Txt v="caption">Te recomienda cocheras con precios y espacios reales</Txt>
          </View>
        </View>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: S.xl, paddingBottom: S.lg, gap: S.md, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={{ flex: 1, justifyContent: 'flex-end', gap: S.sm, paddingTop: S.xl }}>
              <Txt v="body" color={C.muted} style={{ marginBottom: S.sm }}>
                Pregúntame por cocheras cerca, precios, horarios o cómo funcionan las reservas.
              </Txt>
              {SUGGESTIONS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => send(s)}
                  style={({ pressed }) => ({ backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.control, padding: 14, opacity: pressed ? 0.8 : 1 })}
                >
                  <Txt v="bodyStrong">{s}</Txt>
                </Pressable>
              ))}
            </View>
          }
          renderItem={({ item }) =>
            item.role === 'user' ? (
              <View style={{ alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: C.anil, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Txt v="body" color="#fff">
                  {item.content}
                </Txt>
              </View>
            ) : (
              <View style={{ alignSelf: 'flex-start', maxWidth: '92%', gap: S.sm }}>
                <View style={{ backgroundColor: item.error ? C.dangerSoft : C.surface, borderWidth: 1, borderColor: item.error ? '#F3C7C3' : C.line, borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <Txt v="body" color={item.error ? C.danger : C.ink}>
                    {item.content}
                  </Txt>
                </View>
                {item.sedes?.map((s) => <ParkingCard key={s.id} sede={s} compact onPress={() => router.push(`/cochera/${s.id}`)} />)}
              </View>
            )
          }
          ListFooterComponent={
            ask.isPending ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: S.sm }}>
                <ActivityIndicator color={C.anil} size="small" />
                <Txt v="small">Parki está consultando las cocheras…</Txt>
              </View>
            ) : undefined
          }
        />
        <View style={{ flexDirection: 'row', gap: S.sm, padding: S.md, paddingHorizontal: S.lg, backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.line }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Escribe tu pregunta"
            placeholderTextColor={C.faint}
            onSubmitEditing={() => send(text)}
            returnKeyType="send"
            maxLength={500}
            style={[
              { flex: 1, minHeight: 46, borderRadius: R.control, backgroundColor: C.piedra, paddingHorizontal: 14, fontFamily: F.bodyMedium, fontSize: 15, color: C.ink },
              Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
            ]}
          />
          <Pressable
            onPress={() => send(text)}
            disabled={!text.trim() || ask.isPending}
            accessibilityRole="button"
            accessibilityLabel="Enviar"
            style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, backgroundColor: C.carmin, alignItems: 'center', justifyContent: 'center', opacity: !text.trim() ? 0.4 : pressed ? 0.8 : 1 })}
          >
            <Ionicons name="arrow-up" size={22} color="#fff" />
          </Pressable>
        </View>
        <Txt v="caption" center style={{ backgroundColor: C.surface, paddingBottom: 6 }}>
          Parki no hace reservas ni pagos, y puede equivocarse.
        </Txt>
      </KeyboardSafe>
    </SafeAreaView>
  );
}
