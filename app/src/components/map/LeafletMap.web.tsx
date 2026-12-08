import { createElement, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { buildMapHtml, type MapCommand, type MapEvent } from './mapHtml';
import type { LeafletMapHandle, LeafletMapProps } from './LeafletMap';

/** Mapa Leaflet dentro de un iframe (versión web publicada en Cloudflare Pages). */
export const LeafletMap = forwardRef<LeafletMapHandle, LeafletMapProps>(function LeafletMap({ initial, pickMode, onEvent, style }, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const queue = useRef<MapCommand[]>([]);
  const cb = useRef(onEvent);
  cb.current = onEvent;
  const html = useMemo(() => buildMapHtml({ lat: initial.lat, lng: initial.lng, zoom: initial.zoom ?? 15, pickMode }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const deliver = useCallback((cmd: MapCommand) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ ...cmd, __pk: 1 }), '*');
  }, []);

  useImperativeHandle(ref, () => ({
    send(cmd) {
      if (ready.current) deliver(cmd);
      else queue.current.push(cmd);
    },
  }));

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let msg: MapEvent;
      try {
        msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        ready.current = true;
        queue.current.splice(0).forEach(deliver);
      }
      cb.current?.(msg);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [deliver]);

  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style]}>
      {createElement('iframe', {
        ref: frame,
        srcDoc: html,
        title: 'Mapa de cocheras',
        style: { border: 0, width: '100%', height: '100%', display: 'block' },
      })}
    </View>
  );
});
