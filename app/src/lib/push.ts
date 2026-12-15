import { Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from './api';
import { savePushTokenLocally } from './pushToken';

/**
 * Notificaciones push con Expo Notifications (especificación 004). El API envía cada aviso al servicio
 * de Expo, que lo entrega por FCM (Android) o APNs (iOS); el sistema lo muestra en el panel de
 * notificaciones aunque la app esté cerrada. En la web no hay push: solo la bandeja de la app.
 */
export const pushSupported = Platform.OS !== 'web';

/** Mismo id que usa el API (`ANDROID_CHANNEL`). Importancia alta: aparece arriba de la pantalla. */
export const ANDROID_CHANNEL = 'avisos';

if (pushSupported) {
  // Con la app abierta también se muestra el aviso (banner, sonido y en la lista del panel)
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Avisos de ParkeaYa',
    description: 'Reservas, pagos, ingresos, salidas y recordatorios',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: '#C8235F',
    sound: 'default',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    showBadge: true,
  });
}

export type PushStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function pushStatus(): Promise<PushStatus> {
  if (!pushSupported || !Device.isDevice) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

/**
 * Pide permiso si hace falta (en Android 13+ e iOS aparece el diálogo del sistema) y devuelve el
 * token de Expo de este celular, o null si no hay permiso o es un emulador.
 */
export async function getExpoPushToken(): Promise<string | null> {
  if (!pushSupported || !Device.isDevice) return null;
  // En Android 13+ el canal debe existir antes de pedir el permiso
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return null;
  const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ?? Constants.easConfig?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

/** Registra este celular en la cuenta con sesión iniciada. Devuelve false si no hay permiso. */
export async function registerThisDevice(): Promise<boolean> {
  const token = await getExpoPushToken();
  if (!token) return false;
  await api('/me/push-token', { body: { token, platform: Platform.OS === 'ios' ? 'ios' : 'android', deviceName: Device.modelName ?? undefined } });
  await savePushTokenLocally(token);
  return true;
}

/** Si el usuario negó el permiso, solo puede activarlo desde los ajustes del sistema. */
export const openSystemSettings = () => Linking.openSettings();
