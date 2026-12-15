import { storage } from './storage';

// Token de Expo de este celular. No es una credencial de la cuenta: solo identifica a dónde enviar avisos.
const KEY = 'parkeaya.pushToken';

export const getSavedPushToken = () => storage.get(KEY);
export const savePushTokenLocally = (token: string) => storage.set(KEY, token);

/**
 * Avisa al API que este celular ya no debe recibir los avisos de la cuenta. Se usa cuando la sesión
 * vence sin que el usuario cierre sesión (el cierre normal envía el token en /auth/logout).
 */
export async function releasePushToken(apiUrl: string, refreshToken: string) {
  const pushToken = await getSavedPushToken().catch(() => null);
  if (!pushToken) return;
  await fetch(`${apiUrl}/auth/logout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken, pushToken }),
  }).catch(() => undefined);
}
