import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Every ad we hand out carries a signed token (ad, campaign, placement, topic, expiry).
 * Views and clicks must send it back, so nobody can invent views/clicks for
 * any ad id, or change the placement.
 */
export interface AdTokenData {
  adId: string;
  campaignId: string;
  placement: string;
  category: string | null;
  /** expiry, ms since 1970 */
  exp: number;
  /** random, so each served ad has its own token (used to count a view/click once) */
  n: string;
}

const secret = () => process.env.AD_TOKEN_SECRET || process.env.JWT_SECRET || 'dev-ad-secret';
const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

export function makeToken(data: AdTokenData): string {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** Returns the data if the signature is right (expiry is checked by the caller). */
export function readToken(token: string): AdTokenData | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || token.length > 600) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()) as AdTokenData;
  } catch {
    return null;
  }
}

/** Search-engine bots and link previews must never cost an advertiser money. */
export const isBot = (userAgent = '') =>
  !userAgent || /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview|headlesschrome|lighthouse|curl|wget|python|axios|node-fetch/i.test(userAgent);
