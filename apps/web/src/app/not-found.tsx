import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false, follow: true } };

export default function NotFound() {
  return (
    <div className="auth">
      <div className="auth-panel">
        <h1>Page not found</h1>
        <p className="auth-lead">This question may have been removed, or the link is wrong.</p>
        <div style={{ marginTop: 24 }}>
          <ButtonLink href="/">Browse questions</ButtonLink>
        </div>
      </div>
    </div>
  );
}
