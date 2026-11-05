'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { NotificationBell } from './NotificationBell';
import { Avatar, Button, ButtonLink } from './ui';

/** Advertising switch: set NEXT_PUBLIC_ADS_ENABLED=true in .env.local to show the Advertise link. */
const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === 'true';
const ADS_URL = process.env.NEXT_PUBLIC_ADS_URL ?? 'http://localhost:3001';

export function Header() {
  const { user, ready, logout } = useAuth();
  const path = usePathname();

  return (
    <header className="header">
      <div className="container header-inner">
        <Link href="/" className="logo" aria-label="TechForum home">
          <span className="logo-mark" aria-hidden>
            &lt;/&gt;
          </span>
          TechForum<span className="logo-suffix">.dev</span>
        </Link>

        <nav className="nav" aria-label="Main">
          <Link href="/" aria-current={path === '/' || path.startsWith('/topics') || path.startsWith('/questions') ? 'page' : undefined}>
            Questions
          </Link>
          <Link href="/ask" aria-current={path === '/ask' ? 'page' : undefined}>
            Ask a question
          </Link>
          {ADS_ENABLED && <a href={ADS_URL}>Advertise</a>}
          {user?.role === 'admin' && (
            <Link href="/admin" aria-current={path === '/admin' ? 'page' : undefined}>
              Admin
            </Link>
          )}
        </nav>

        <div className="header-actions">
          {ready && !user && (
            <>
              <ButtonLink href="/login" variant="ghost">
                Log in
              </ButtonLink>
              <ButtonLink href="/register">Sign up</ButtonLink>
            </>
          )}
          {user && (
            <>
              <NotificationBell />
              <Link href="/profile" className="user-chip" aria-label="Your profile">
                <Avatar name={user.name} src={user.avatarUrl} />
                <span className="user-tag-name">{user.name}</span>
              </Link>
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
