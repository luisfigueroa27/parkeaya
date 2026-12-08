import { createElement, useEffect, useRef } from 'react';
import { View } from 'react-native';
import type { WebPanelProps } from './WebPanel';

/** Versión web: iframe con la página del Worker; los mensajes llegan por postMessage. */
export function WebPanel({ url, onMessage, style, height }: WebPanelProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const cb = useRef(onMessage);
  cb.current = onMessage;
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        cb.current(typeof e.data === 'string' ? JSON.parse(e.data) : e.data);
      } catch {
        /* mensaje no JSON */
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);
  return (
    <View style={[height ? { height } : { flex: 1 }, style]}>
      {createElement('iframe', {
        ref: frame,
        src: url,
        title: 'ParkeaYa',
        allow: 'payment',
        style: { border: 0, width: '100%', height: '100%', display: 'block', background: 'transparent' },
      })}
    </View>
  );
}
