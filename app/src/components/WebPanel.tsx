import React, { useState } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';

const RNWebView = WebView as unknown as React.ComponentType<WebViewProps>;
import { C } from '../theme';

export interface WebPanelProps {
  url: string;
  onMessage: (msg: { type: string; [k: string]: unknown }) => void;
  style?: StyleProp<ViewStyle>;
  height?: number;
}

/**
 * Página web del Worker dentro de la app (Turnstile y checkout de Culqi).
 * La página avisa a la app con postMessage (JSON).
 */
export function WebPanel({ url, onMessage, style, height }: WebPanelProps) {
  const [loading, setLoading] = useState(true);
  return (
    <View style={[height ? { height } : { flex: 1 }, style]}>
      <RNWebView
        source={{ uri: url }}
        originWhitelist={['https://*', 'http://*']}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        setSupportMultipleWindows={false}
        onLoadEnd={() => setLoading(false)}
        onMessage={(e) => {
          try {
            onMessage(JSON.parse(e.nativeEvent.data));
          } catch {
            /* mensaje no JSON */
          }
        }}
        style={{ backgroundColor: 'transparent' }}
      />
      {loading ? (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={C.anil} />
        </View>
      ) : null}
    </View>
  );
}
