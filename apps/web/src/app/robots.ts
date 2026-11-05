import type { MetadataRoute } from 'next';
import { absUrl, SITE_URL } from '@/lib/site';

/** /robots.txt — what search engines may crawl, and where the sitemap is. */
export default function robots(): MetadataRoute.Robots {
  // Keep test/staging sites out of Google: set NEXT_PUBLIC_ALLOW_INDEXING=false there.
  if (process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'false') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/profile', '/notifications', '/login', '/register', '/ask', '/*?*q=', '/*?*sort='],
    },
    sitemap: absUrl('/sitemap.xml'),
    host: SITE_URL,
  };
}
