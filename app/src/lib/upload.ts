import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from './api';

/** Elige una imagen de la galería y la sube al endpoint indicado (se guarda en Cloudflare R2). */
export async function pickAndUpload<T = unknown>(path: string): Promise<T | null> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error('Necesitamos permiso para acceder a tus fotos.');
  }
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  const name = a.fileName ?? `foto-${Date.now()}.jpg`;
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = a.file ?? (await (await fetch(a.uri)).blob());
    form.append('file', blob, name);
  } else {
    // React Native acepta { uri, name, type } como archivo en FormData
    form.append('file', { uri: a.uri, name, type: a.mimeType ?? 'image/jpeg' } as unknown as Blob);
  }
  return api<T>(path, { form });
}
