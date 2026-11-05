'use client';

import { useState } from 'react';
import { domainOf } from '@/lib/campaign-format';

export interface PreviewAd {
  businessName: string;
  headline: string;
  text: string;
  linkUrl: string;
  ctaLabel: string;
  imageUrl: string | null;
  logoUrl: string | null;
}

/** The ad exactly as it will look on the forum (same markup the forum uses). */
export function AdCard({ ad, compact }: { ad: PreviewAd; compact?: boolean }) {
  const name = ad.businessName.trim() || 'Your business';
  return (
    <article className={`ad-card ${compact ? 'ad-compact' : ''}`}>
      <div className="ad-by">
        {ad.logoUrl ? (
          <img className="ad-logo" src={ad.logoUrl} alt="" />
        ) : (
          <span className="ad-logo ad-logo-empty" aria-hidden>
            {name[0]?.toUpperCase()}
          </span>
        )}
        <span className="ad-by-text">
          <strong>{name}</strong>
          <span>Sponsored</span>
        </span>
      </div>
      <h3 className="ad-headline">{ad.headline.trim() || 'Your headline appears here'}</h3>
      {ad.text.trim() && <p className="ad-text">{ad.text.trim()}</p>}
      {ad.imageUrl && <img className="ad-image" src={ad.imageUrl} alt="" />}
      <div className="ad-foot">
        <span className="ad-domain">{domainOf(ad.linkUrl) || 'yourwebsite.com'}</span>
        <span className="ad-cta">{ad.ctaLabel}</span>
      </div>
    </article>
  );
}

/** Grey stand-in for a question, so the ad is shown in context. */
const Ghost = ({ wide }: { wide?: boolean }) => (
  <div className="ghost-q" aria-hidden>
    <span className="ghost-count" />
    <span className="ghost-lines">
      <i style={{ width: '30%' }} />
      <i style={{ width: wide ? '85%' : '70%', height: 12 }} />
      <i style={{ width: '95%' }} />
    </span>
  </div>
);

/** Preview panel with "Question feed" / "Question page" tabs. */
export function AdPreview({ ad, placements }: { ad: PreviewAd; placements: string[] }) {
  const [tab, setTab] = useState<'feed' | 'page'>('feed');
  const shown = placements.length === 1 ? (placements[0] === 'question_page' ? 'page' : 'feed') : tab;

  return (
    <div className="preview">
      <div className="preview-head">
        <span className="stat-label">Ad preview</span>
        {placements.length > 1 && (
          <div className="seg" role="tablist" aria-label="Preview">
            <button type="button" role="tab" aria-selected={shown === 'feed'} onClick={() => setTab('feed')}>
              Feed
            </button>
            <button type="button" role="tab" aria-selected={shown === 'page'} onClick={() => setTab('page')}>
              Question page
            </button>
          </div>
        )}
      </div>

      {shown === 'feed' ? (
        <div className="preview-frame">
          <Ghost wide />
          <div className="preview-ad">
            <AdCard ad={ad} />
          </div>
          <Ghost />
        </div>
      ) : (
        <div className="preview-frame preview-page">
          <div className="ghost-article" aria-hidden>
            <i style={{ width: '80%', height: 14 }} />
            <i style={{ width: '100%' }} />
            <i style={{ width: '92%' }} />
            <i style={{ width: '60%' }} />
          </div>
          <div className="preview-side">
            <AdCard ad={ad} compact />
          </div>
        </div>
      )}
      <p className="field-hint">All ads show a “Sponsored” label. The final look can differ slightly by screen size.</p>
    </div>
  );
}
