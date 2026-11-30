import { useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';

export default function CompanyMap({ url }: { url: string }) {
  const { height } = useWindowDimensions();

  return (
    <WebView
      accessibilityLabel="裁罰紀錄與登記地址地圖"
      source={{ uri: url }}
      style={{ height: Math.max(430, height - 155), flex: 0 }}
    />
  );
}
