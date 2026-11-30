export default function CompanyMap({ url }: { url: string }) {
  return (
    <iframe
        title="裁罰紀錄與登記地址地圖"
        src={url}
      style={{ width: '100%', height: 'calc(100dvh - 108px)', minHeight: 430, border: 0, display: 'block' }}
    />
  );
}
