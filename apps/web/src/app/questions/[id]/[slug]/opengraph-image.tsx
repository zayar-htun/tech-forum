import { ImageResponse } from 'next/og';
import { ogFonts } from '@/lib/og-fonts';
import { api } from '@/lib/api';
import { clip, SITE_NAME } from '@/lib/site';
import { QuestionDetail } from '@/lib/types';

/** Share image for one question: its title, topic and number of answers (1200×630) */
export const alt = 'Question on TechForum';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function QuestionOgImage({ params }: { params: Promise<{ id: string; slug: string }> }) {
  const { id } = await params;
  const q = await api<QuestionDetail>(`/questions/${id}`).catch(() => null);
  const title = q ? clip(q.title, 120) : 'A technical question';
  const answers = q?.answerCount ?? 0;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#f5f6f9', color: '#141b2d', fontFamily: 'Public Sans' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 34, fontWeight: 700 }}>
            <div style={{ width: 60, height: 60, borderRadius: 14, background: '#087e75', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>&lt;/&gt;</div>
            {SITE_NAME}
          </div>
          {q?.category && (
            <div style={{ display: 'flex', padding: '10px 24px', borderRadius: 999, background: '#e4eaf6', color: '#1d3566', fontSize: 28, fontWeight: 700 }}>{q.category.name}</div>
          )}
        </div>
        <div style={{ display: 'flex', fontSize: title.length > 70 ? 56 : 68, fontWeight: 800, lineHeight: 1.15, letterSpacing: -1.5 }}>{title}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 30, color: '#4a5468' }}>
          <div style={{ display: 'flex', padding: '10px 22px', borderRadius: 12, background: answers ? '#087e75' : '#fff', color: answers ? '#fff' : '#141b2d', border: '2px solid #087e75', fontWeight: 700 }}>
            {answers ? `${answers} answer${answers === 1 ? '' : 's'}` : 'Waiting for answers'}
          </div>
          {q?.hasLawyerAnswer && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: '#1d3566' }}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1d3566" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              Verified member answered
            </div>
          )}
          {q?.jurisdiction && <div style={{ display: 'flex' }}>{q.jurisdiction}</div>}
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
