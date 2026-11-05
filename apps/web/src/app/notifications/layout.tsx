import type { Metadata } from 'next';
import { ReactNode } from 'react';

/** /notifications — Private page: kept out of Google. */
export const metadata: Metadata = { title: 'Notifications', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
