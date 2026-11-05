// Site-wide settings used for SEO (titles, links in Google, social previews).

/** Public address of the forum, e.g. https://legalforum.ae (no trailing slash). Set NEXT_PUBLIC_SITE_URL. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const SITE_NAME = 'TechForum';
export const SITE_TITLE = 'TechForum — Build, debug and share what you know';
export const SITE_DESCRIPTION =
  'A community for developers to ask technical questions, share code and solve problems together. Explore programming, frameworks, databases and developer tools.';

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
