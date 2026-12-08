import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// En el celular los tokens se guardan cifrados (Keychain / Keystore). En la web, en localStorage.
export const storage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return globalThis.localStorage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    }
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string) {
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.setItem(key, value);
      } catch {
        /* almacenamiento no disponible */
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string) {
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        /* sin almacenamiento */
      }
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};
