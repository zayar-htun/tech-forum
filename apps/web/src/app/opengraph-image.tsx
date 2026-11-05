import { ImageResponse } from 'next/og';
import { ogFonts } from '@/lib/og-fonts';
import { SITE_NAME } from '@/lib/site';

/** Default share image for the site (1200×630) */
export const alt = `${SITE_NAME} — UAE legal questions answered by lawyers`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#14213d', color: '#fff', fontFamily: 'Public Sans' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 40, fontWeight: 700 }}>
          <div style={{ width: 72, height: 72, borderRadius: 16, background: '#fff', color: '#14213d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 48 }}>§</div>
          {SITE_NAME}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.1, letterSpacing: -2, maxWidth: 950 }}>Get a straight answer to your legal question.</div>
          <div style={{ fontSize: 32, color: '#c9d4ea' }}>Work · Rent · Family · Business — free answers from UAE lawyers</div>
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
