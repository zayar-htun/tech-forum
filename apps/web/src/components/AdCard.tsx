/** A sponsored ad, as advertisers designed it in the Ads Manager. */
export interface AdCardData {
  businessName: string;
  headline: string;
  text: string | null;
  linkUrl: string;
  ctaLabel: string;
  imageUrl: string | null;
  logoUrl: string | null;
}

const domainOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

export function AdCard({ ad, compact }: { ad: AdCardData; compact?: boolean }) {
  return (
    <article className={`ad-card ${compact ? 'ad-compact' : ''}`}>
      <div className="ad-by">
        {ad.logoUrl ? (
          <img className="ad-logo" src={ad.logoUrl} alt="" />
        ) : (
          <span className="ad-logo ad-logo-empty" aria-hidden>
            {ad.businessName[0]?.toUpperCase()}
          </span>
        )}
        <span className="ad-by-text">
          <strong>{ad.businessName}</strong>
          <span>Sponsored</span>
        </span>
      </div>
      <h3 className="ad-headline">{ad.headline}</h3>
      {ad.text && <p className="ad-text">{ad.text}</p>}
      {ad.imageUrl && <img className="ad-image" src={ad.imageUrl} alt="" />}
      <div className="ad-foot">
        <span className="ad-domain">{domainOf(ad.linkUrl)}</span>
        <span className="ad-cta">{ad.ctaLabel}</span>
      </div>
    </article>
  );
}
