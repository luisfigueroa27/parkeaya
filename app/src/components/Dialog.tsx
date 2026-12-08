import { useEffect } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { Ionicons } from '@expo/vector-icons';
import { C, F, R, S } from '../theme';
import { Button, Txt } from './ui';

// Diálogos y avisos propios: Alert.alert no funciona en la versión web.

interface DialogReq {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string | null;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
}

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'bad' | 'info';
}

const useDialogs = create<{ dialog: DialogReq | null; toast: Toast | null }>(() => ({ dialog: null, toast: null }));

export function confirmDialog(opts: Omit<DialogReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useDialogs.setState({ dialog: { cancelText: 'Cancelar', ...opts, resolve } }));
}

export function alertDialog(title: string, message?: string) {
  return confirmDialog({ title, message, confirmText: 'Entendido', cancelText: null });
}

export function toast(text: string, tone: Toast['tone'] = 'ok') {
  useDialogs.setState({ toast: { id: Date.now(), text, tone } });
}

export function DialogHost() {
  const { dialog, toast: t } = useDialogs();
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => useDialogs.setState({ toast: null }), 3200);
    return () => clearTimeout(timer);
  }, [t]);
  const close = (ok: boolean) => {
    dialog?.resolve(ok);
    useDialogs.setState({ dialog: null });
  };
  return (
    <>
      <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={() => close(false)}>
        <View style={{ flex: 1, backgroundColor: C.overlay, justifyContent: 'center', padding: S.xl }}>
          <View style={{ backgroundColor: C.surface, borderRadius: R.sheet, padding: S.xl, gap: S.md, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
            <Txt v="h2">{dialog?.title}</Txt>
            {dialog?.message ? <Txt v="body" color={C.muted}>{dialog.message}</Txt> : null}
            <View style={{ gap: S.sm, marginTop: S.sm }}>
              <Button title={dialog?.confirmText ?? 'Aceptar'} variant={dialog?.destructive ? 'danger' : 'primary'} onPress={() => close(true)} />
              {dialog?.cancelText ? <Button title={dialog.cancelText} variant="ghost" onPress={() => close(false)} /> : null}
            </View>
          </View>
        </View>
      </Modal>
      {t ? (
        <SafeAreaView pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }}>
          <Pressable
            onPress={() => useDialogs.setState({ toast: null })}
            style={{ marginTop: 8, marginHorizontal: S.xl, backgroundColor: t.tone === 'bad' ? C.danger : C.anil, borderRadius: R.control, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', gap: 8, alignItems: 'center', maxWidth: 460 }}
          >
            <Ionicons name={t.tone === 'bad' ? 'alert-circle' : t.tone === 'ok' ? 'checkmark-circle' : 'information-circle'} size={18} color={t.tone === 'ok' ? C.retama : '#fff'} />
            <Text style={{ color: '#fff', fontFamily: F.bodySemi, fontSize: 14, flexShrink: 1 }}>{t.text}</Text>
          </Pressable>
        </SafeAreaView>
      ) : null}
    </>
  );
}
