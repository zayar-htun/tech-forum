'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Avatar, Button, ButtonLink } from './ui';

const FORUM = process.env.NEXT_PUBLIC_FORUM_URL ?? 'http://localhost:3000';

export function AdsHeader() {
  const { user, ready, logout } = useAuth();
  const path = usePathname();
  const current = (href: string) => (path === href ? 'page' : undefined);
  return (
    <header className="header">
      <div className="container header-inner">
        <Link href="/" className="logo" aria-label="LegalForum Ads Manager home">
          <span className="logo-mark" aria-hidden>
            §
          </span>
          LegalForum <span className="logo-ads">Ads</span>
        </Link>
        <nav className="nav" aria-label="Main">
          {user && (
            <>
              <Link href="/" aria-current={current('/')}>
                Dashboard
              </Link>
              <Link href="/plans" aria-current={current('/plans')}>
                Plans
              </Link>
              <Link href="/billing" aria-current={current('/billing')}>
                Billing
              </Link>
            </>
          )}
          <a href={FORUM}>Back to LegalForum</a>
        </nav>
        <div className="header-actions">
          {ready && !user && (
            <>
              <ButtonLink href="/login" variant="ghost">
                Log in
              </ButtonLink>
              <ButtonLink href="/register">Get started</ButtonLink>
            </>
          )}
          {user && (
            <>
              <span className="user-chip">
                <Avatar name={user.name} />
                <span className="user-tag-name">{user.name}</span>
              </span>
              <Button variant="secondary" size="sm" onClick={logout}>
                Log out
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
