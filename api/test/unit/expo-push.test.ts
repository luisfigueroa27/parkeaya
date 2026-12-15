import { afterEach, describe, expect, it, vi } from 'vitest';
import { isExpoPushToken, sendExpoPush } from '../../src/integrations/expo-push';
import type { Env } from '../../src/env';

afterEach(() => vi.restoreAllMocks());

describe('cliente de Expo Push', () => {
  it('reconoce los tokens de Expo', () => {
    expect(isExpoPushToken('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
    expect(isExpoPushToken('fcm:abc')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[<script>]')).toBe(false);
  });

  it('envía de a 100 mensajes y usa el token de acceso si está configurado', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      const msgs = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ data: msgs.map(() => ({ status: 'ok', id: 't' })) }), { status: 200 });
    });
    const env = { EXPO_ACCESS_TOKEN: 'token-de-expo' } as unknown as Env;
    const messages = Array.from({ length: 230 }, (_, i) => ({ to: `ExponentPushToken[dispositivo-${String(i).padStart(4, '0')}]`, title: 'T', body: 'B' }));
    const tickets = await sendExpoPush(env, messages);
    expect(tickets).toHaveLength(230);
    expect(f).toHaveBeenCalledTimes(3);
    expect((f.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer token-de-expo' });
  });
});
