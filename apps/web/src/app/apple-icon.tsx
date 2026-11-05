import { ImageResponse } from 'next/og';

/** Icon for iPhone home screens (180×180 PNG) */
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#101c2b', color: '#fff', fontSize: 76, fontWeight: 700 }}>
        &lt;/&gt;
      </div>
    ),
    size,
  );
}
