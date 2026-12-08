import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

// Los tipos de react-native-webview 14 resuelven las props a `never` con TS estricto; se corrigen aquí.
const RNWebView = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebView> }>;
import { buildMapHtml, type MapCommand, type MapEvent } from './mapHtml';

export interface LeafletMapProps {
  initial: { lat: number; lng: number; zoom?: number };
  pickMode?: boolean;
  onEvent?: (e: MapEvent) => void;
  style?: StyleProp<ViewStyle>;
}

export interface LeafletMapHandle {
  send: (cmd: MapCommand) => void;
}

/** Mapa Leaflet dentro de un WebView (Android / iOS). */
export const LeafletMap = forwardRef<LeafletMapHandle, LeafletMapProps>(function LeafletMap({ initial, pickMode, onEvent, style }, ref) {
  const web = useRef<WebView>(null);
  const ready = useRef(false);
  const queue = useRef<MapCommand[]>([]);
  // El HTML se construye una sola vez; los cambios se envían como comandos
  const html = useMemo(() => buildMapHtml({ lat: initial.lat, lng: initial.lng, zoom: initial.zoom ?? 15, pickMode }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const deliver = useCallback((cmd: MapCommand) => {
    web.current?.injectJavaScript(`window.__recv && window.__recv(${JSON.stringify(cmd)}); true;`);
  }, []);

  useImperativeHandle(ref, () => ({
    send(cmd) {
      if (ready.current) deliver(cmd);
      else queue.current.push(cmd);
    },
  }));

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: MapEvent;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'ready') {
      ready.current = true;
      queue.current.splice(0).forEach(deliver);
    }
    onEvent?.(msg);
  };

  return (
    <View style={[{ flex: 1, overflow: 'hidden' }, style]}>
      <RNWebView
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://mapa.parkeaya.local/' }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        cacheEnabled
        cacheMode="LOAD_DEFAULT"
        // En desarrollo el API puede ser http://192.168.x.x; en producción todo es https
        mixedContentMode="compatibility"
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
});
