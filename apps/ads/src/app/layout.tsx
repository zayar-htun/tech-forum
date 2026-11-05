import '@fontsource-variable/public-sans';
import './globals.css';
import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { AdsHeader } from '@/components/AdsHeader';
import { AuthProvider } from '@/lib/auth-context';

export const metadata: Metadata = {
  title: { default: 'LegalForum Ads Manager', template: '%s | LegalForum Ads' },
  description: 'Advertise to people looking for legal help in the UAE.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="ads-app">
        <AuthProvider>
          <AdsHeader />
          <main className="container main">{children}</main>
          <footer className="footer">
            <div className="container footer-inner">
              <div className="footer-legal">
                <p>
                  <strong>All ads are reviewed before they go live</strong> and are always labelled “Sponsored” on
                  LegalForum.
                </p>
                <p className="footer-copy">© {new Date().getFullYear()} LegalForum</p>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
