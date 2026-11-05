import type { Metadata } from 'next';
import { ReactNode } from 'react';

/** /profile — Private page: kept out of Google. */
export const metadata: Metadata = { title: 'Your profile', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
