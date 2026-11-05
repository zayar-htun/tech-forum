import '@fontsource-variable/public-sans';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { ReactNode } from 'react';
import { Header } from '@/components/Header';
import { AuthProvider } from '@/lib/auth-context';
import { absUrl, jsonLd, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/lib/site';

/** Defaults for every page. Pages override title/description/canonical. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ['programming', 'developer community', 'technical questions', 'debugging', 'code examples', 'web development', 'databases'],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: '/',
    locale: 'en_AE',
  },
  twitter: { card: 'summary_large_image', title: SITE_TITLE, description: SITE_DESCRIPTION },
  // NEXT_PUBLIC_ALLOW_INDEXING=false (test servers) → the whole site is hidden from Google
  robots: process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'false' ? { index: false, follow: false } : {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
  // Google Search Console → Settings → Ownership verification → HTML tag → the "content" value
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  category: 'technology',
};

export const viewport: Viewport = {
  themeColor: '#101c2b',
  width: 'device-width',
  initialScale: 1,
};

/** Tells Google the site name and enables the search box under the result. */
const siteSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': absUrl('/#website'),
      url: absUrl('/'),
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: 'en',
      publisher: { '@id': absUrl('/#organization') },
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${absUrl('/')}?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'Organization',
      '@id': absUrl('/#organization'),
      name: SITE_NAME,
      url: absUrl('/'),
      logo: absUrl('/icon.svg'),
    },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(siteSchema)} />
        <AuthProvider>
          <Header />
          <main className="container main">{children}</main>
          <footer className="footer">
            <div className="container footer-inner">
              <div className="footer-legal">
                <p>
                  <strong>Built on curiosity. Better together.</strong> Share useful examples, explain your thinking,
                  and help the next developer find their answer.
                </p>
                <p className="footer-copy">© {new Date().getFullYear()} TechForum</p>
              </div>
              <nav className="footer-links" aria-label="Footer">
                <Link href="/ask">Ask a question</Link>
                <Link href="#" rel="nofollow">Terms</Link>
                <Link href="#" rel="nofollow">Privacy</Link>
                <Link href="#" rel="nofollow">Community rules</Link>
              </nav>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
