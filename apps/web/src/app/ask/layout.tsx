import type { Metadata } from 'next';
import { ReactNode } from 'react';

/** /ask — a form, so it isn't indexed; links on it are still followed. */
export const metadata: Metadata = {
  title: 'Ask a legal question',
  description: 'Ask a legal question about life in the UAE. Free answers from verified lawyers and the community. You can post anonymously.',
  alternates: { canonical: '/ask' },
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
