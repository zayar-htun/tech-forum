// Site-wide settings used for SEO (titles, links in Google, social previews).

/** Public address of the forum, e.g. https://legalforum.ae (no trailing slash). Set NEXT_PUBLIC_SITE_URL. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const SITE_NAME = 'LegalForum';
export const SITE_TITLE = 'LegalForum — UAE legal questions answered by lawyers';
export const SITE_DESCRIPTION =
  'Ask a legal question about work, rent, family or business in the UAE and get free answers from verified lawyers and the community. Post anonymously.';

/** "/questions/1" → "https://legalforum.ae/questions/1" */
export const absUrl = (path = '/') => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;

/** Plain one-line text, cut at a word boundary: for meta descriptions (≈155 chars). */
export function clip(text: string, max = 155): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 60 ? cut.lastIndexOf(' ') : cut.length).replace(/[,.;:!?-]+$/, '')}…`;
}

/** JSON-LD for a <script> tag, safe against "</script>" inside user text. */
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, '\\u003c') });
