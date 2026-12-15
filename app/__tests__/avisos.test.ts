import { router } from 'expo-router';
import { openNotification } from '../src/lib/notifications';
import { releasePushToken } from '../src/lib/pushToken';
import { storage } from '../src/lib/storage';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('../src/lib/storage', () => ({ storage: { get: jest.fn(), set: jest.fn(), remove: jest.fn() } }));

const push = router.push as jest.Mock;
const navigate = router.navigate as jest.Mock;
beforeEach(() => jest.clearAllMocks());

describe('tocar un aviso abre la pantalla correcta (especificación 004)', () => {
  it('conductor: abre su reserva', () => {
    openNotification('reserva_confirmada', { reservationId: 'res_1', kind: 'reserva_confirmada' }, 'conductor');
    expect(push).toHaveBeenCalledWith('/reserva/res_1');
  });

  it('administrador: abre la sede por revisar', () => {
    openNotification('sede_pendiente', { sedeId: 'sede_9' }, 'admin');
    expect(push).toHaveBeenCalledWith('/admin/sede/sede_9');
  });

  it('anfitrión: liquidaciones van a finanzas y el resto a la operación', () => {
    openNotification('liquidacion_pagada', { withdrawalId: 'w_1' }, 'anfitrion');
    expect(navigate).toHaveBeenCalledWith('/finanzas');
    openNotification('capacidad', { sedeId: 'sede_1' }, 'anfitrion');
    expect(navigate).toHaveBeenCalledWith('/operacion');
  });

  it('sin datos para abrir algo concreto, muestra la bandeja', () => {
    openNotification('pago_fallido', {}, 'conductor');
    expect(push).toHaveBeenCalledWith('/notificaciones');
  });

  it('ignora datos que no son texto', () => {
    openNotification('reserva_confirmada', { reservationId: { malicioso: true } }, 'conductor');
    expect(push).toHaveBeenCalledWith('/notificaciones');
  });
});

describe('al vencer la sesión, el celular deja de recibir avisos', () => {
  it('envía el token del celular al API', async () => {
    (storage.get as jest.Mock).mockResolvedValue('ExponentPushToken[celular-0001]');
    const f = jest.fn(async () => new Response('{}', { status: 200 }));
    globalThis.fetch = f as unknown as typeof fetch;
    await releasePushToken('https://api.test', 'refresh-token-viejo');
    expect(f).toHaveBeenCalledWith('https://api.test/auth/logout', expect.objectContaining({ method: 'POST' }));
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toEqual({ refreshToken: 'refresh-token-viejo', pushToken: 'ExponentPushToken[celular-0001]' });
  });

  it('si el celular nunca se registró, no llama al API', async () => {
    (storage.get as jest.Mock).mockResolvedValue(null);
    const f = jest.fn();
    globalThis.fetch = f as unknown as typeof fetch;
    await releasePushToken('https://api.test', 'refresh');
    expect(f).not.toHaveBeenCalled();
  });
});
