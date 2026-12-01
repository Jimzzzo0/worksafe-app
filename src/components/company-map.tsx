import { useEffect, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';

export default function CompanyMap({ url }: { url: string }) {
  const { height } = useWindowDimensions();
  const webRef = useRef<WebView>(null);
  const prevUrl = useRef<string>(url);

  useEffect(() => {
    if (prevUrl.current !== url) {
      prevUrl.current = url;
      webRef.current?.reload();
    }
  }, [url]);

  return (
    <WebView
      ref={webRef}
      key={url}
      accessibilityLabel="\u88c1\u7f70\u7d00\u9304\u8207\u767b\u8a18\u5730\u5740\u5730\u5716"
      source={{ uri: url }}
      style={{ height: Math.min(440, Math.max(300, height * 0.46)), flex: 0 }}
    />
  );
}
