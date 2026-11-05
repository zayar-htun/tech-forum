import type { Metadata } from 'next';
import { ReactNode } from 'react';

/** /admin — Private page: kept out of Google. */
export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
