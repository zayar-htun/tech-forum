import type { Metadata } from 'next';
import { ReactNode } from 'react';

/** /ask — a form, so it isn't indexed; links on it are still followed. */
export const metadata: Metadata = {
  title: 'Ask a technical question',
  description: 'Ask a technical question about programming, frameworks or infrastructure. Get practical answers from the developer community. You can post anonymously.',
  alternates: { canonical: '/ask' },
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
