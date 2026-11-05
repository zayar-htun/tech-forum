'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { AdCard, AdCardData } from './AdCard';

const ADS_ON = process.env.NEXT_PUBLIC_ADS_ENABLED === 'true';
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

interface ServedAd extends AdCardData {
  /** signed id for counting the view and the click */
  token: string;
}

/**
 * A "Sponsored" ad from the Ads Manager.
 * - Loaded in the browser (not part of the page Google indexes).
 * - Counts a view when at least half of it has been on screen for 1 second.
 * - The link goes through the API (counts the click, then opens the advertiser's site)
 *   and is marked rel="sponsored", as Google requires for paid links.
 * Shows nothing when advertising is off or no ad matches.
 */
export function SponsoredAd({
  placement,
  category,
  where,
  variant,
}: {
  placement: 'question_list_inline' | 'question_page';
  /** topic slug of the page */
  category?: string | null;
  /** location text of the question, e.g. "Dubai, UAE" */
  where?: string | null;
  /** row = inside the question list, side = sidebar of a question page */
  variant: 'row' | 'side';
}) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ADS_ON) return;
    let cancelled = false;
    const params = new URLSearchParams({ placement, lang: 'en' });
    if (category) params.set('category', category);
    if (where) params.set('where', where);
    api<{ ads: ServedAd[] }>(`/ads/serve?${params}`)
      .then((r) => !cancelled && setAd(r.ads[0] ?? null))
      .catch(() => undefined); // an ad problem must never break the page
    return () => {
      cancelled = true;
    };
  }, [placement, category, where]);

  // Count the view once it's really been seen
  useEffect(() => {
    if (!ad || !box.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          timer = setTimeout(() => {
            observer.disconnect();
            api('/ads/view', { method: 'POST', body: { token: ad.token } }).catch(() => undefined);
          }, 1000);
        } else if (timer) clearTimeout(timer);
      },
      { threshold: 0.5 },
    );
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [ad]);

  if (!ad) return null;
  return (
    <div ref={box} className={`sponsored sponsored-${variant}`}>
      <a
        className="sponsored-link"
        href={`${API_URL}/ads/click/${encodeURIComponent(ad.token)}`}
        target="_blank"
        rel="sponsored noopener"
        aria-label={`Sponsored: ${ad.headline} (${ad.businessName})`}
      >
        <AdCard ad={ad} compact={variant === 'side'} />
      </a>
    </div>
  );
}
