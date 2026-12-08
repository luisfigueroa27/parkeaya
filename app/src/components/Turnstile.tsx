import { useState } from 'react';
import { View } from 'react-native';
import { API_URL } from '../lib/api';
import { C, R } from '../theme';
import { Txt } from './ui';
import { WebPanel } from './WebPanel';

/**
 * Cloudflare Turnstile: la página del widget la sirve el propio Worker (/turnstile)
 * y se muestra en un WebView. El token resultante se envía al backend, que lo verifica.
 */
export function Turnstile({ onToken, resetKey = 0 }: { onToken: (token: string | null) => void; resetKey?: number }) {
  const [state, setState] = useState<'cargando' | 'ok' | 'error'>('cargando');
  return (
    <View style={{ gap: 6, marginVertical: 6 }}>
      <View style={{ height: 72, borderRadius: R.control, overflow: 'hidden', backgroundColor: C.surface, borderWidth: 1, borderColor: C.line }}>
        <WebPanel
          key={resetKey}
          url={`${API_URL}/turnstile?theme=light`}
          onMessage={(m) => {
            if (m.type === 'turnstile' && typeof m.token === 'string') {
              setState('ok');
              onToken(m.token);
            } else if (m.type === 'turnstile-expired' || m.type === 'turnstile-error') {
              setState('error');
              onToken(null);
            }
          }}
        />
      </View>
      <Txt v="caption">
        {state === 'ok' ? 'Verificación completada.' : state === 'error' ? 'La verificación falló o venció. Recarga la pantalla.' : 'Protegido por Cloudflare Turnstile contra bots.'}
      </Txt>
    </View>
  );
}
