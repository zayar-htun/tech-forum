import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router';
import { ADS_URL, api, ApiError, FORUM_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Overview } from '../lib/types';
import { Avatar } from './ui';

/** Shared with every page through <Outlet context>. */
export interface PanelContext {
  token: string;
  counts: Overview | null;
  /** advertising turned off on the API (ADS_ENABLED not "true") */
  adsOff: boolean;
  /** "plans" or "wallet" (ADS_BILLING) */
  billing: 'plans' | 'wallet';
  categories: Record<string, string>;
  refresh: () => void;
}
export const usePanel = () => useOutletContext<PanelContext>();

const I = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  ads: 'M4 5h16v11H4zM8 20h8M12 16v4',
  adv: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6',
  law: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  plans: 'M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  users: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  admins: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  out: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
};
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

export function Layout() {
  const { token, admin, logout } = useAuth();
  const [counts, setCounts] = useState<Overview | null>(null);
  const [adsOff, setAdsOff] = useState(false);
  const [billing, setBilling] = useState<'plans' | 'wallet'>('plans');
  const [categories, setCategories] = useState<Record<string, string>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  const refresh = useCallback(() => {
    if (!token) return;
    api<Overview>('/admin/overview', { token }).then(setCounts).catch(() => {});
  }, [token]);

  useEffect(() => {
    refresh();
    api<{ billing?: string; categories: { slug: string; name: string }[] }>('/campaigns/options', { token })
      .then((o) => {
        setAdsOff(false);
        setBilling(o.billing === 'wallet' ? 'wallet' : 'plans');
        setCategories(Object.fromEntries(o.categories.map((c) => [c.slug, c.name])));
      })
      .catch((e) => e instanceof ApiError && e.status === 404 && setAdsOff(true));
  }, [refresh, token]);

  // close the mobile menu after navigating
  useEffect(() => setMenuOpen(false), [location.pathname]);

  if (!token || !admin) return null;
  const t = counts?.todo;

  const link = (to: string, label: string, icon: string, count?: number, warn?: boolean) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `ap-nav-link ${isActive ? 'active' : ''}`}>
      <Icon d={icon} />
      <span>{label}</span>
      {!!count && <span className={`ap-count ${warn ? 'warn' : ''}`}>{count}</span>}
    </NavLink>
  );

  return (
    <div className={`ap ${menuOpen ? 'menu-open' : ''}`}>
      <header className="ap-top">
        <button type="button" className="ap-burger" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
          <span />
          <span />
          <span />
        </button>
        <span className="ap-brand">
          LegalForum <em>Admin</em>
        </span>
      </header>

      <aside className="ap-side">
        <div className="ap-brand ap-brand-side">
          LegalForum <em>Admin</em>
        </div>
        <nav className="ap-nav" aria-label="Admin">
          {link('/', 'Overview', I.home)}
          <p className="ap-nav-group">Review</p>
          {!adsOff && link('/ads', 'Ads', I.ads, t?.pendingAds, true)}
          {!adsOff && link('/advertisers', 'Advertisers', I.adv, t?.pendingAdvertisers, true)}
          {link('/lawyers', 'Lawyers', I.law, t?.pendingLawyers, true)}
          {!adsOff && <p className="ap-nav-group">Money</p>}
          {!adsOff && billing === 'plans' && link('/plans', 'Ad plans', I.plans)}
          {!adsOff && link('/billing', 'Billing', I.bill, t?.pastDuePlans)}
          <p className="ap-nav-group">People</p>
          {link('/members', 'Members', I.users)}
          {link('/admins', 'Admin users', I.admins)}
        </nav>

        <div className="ap-side-foot">
          <a className="ap-nav-link" href={FORUM_URL} target="_blank" rel="noreferrer">
            <Icon d={I.ext} />
            <span>Open forum</span>
          </a>
          {!adsOff && (
            <a className="ap-nav-link" href={ADS_URL} target="_blank" rel="noreferrer">
              <Icon d={I.ext} />
              <span>Open Ads Manager</span>
            </a>
          )}
          <div className="ap-me">
            <Avatar name={admin.name} src={admin.avatarUrl} />
            <div className="ap-me-text">
              <strong>{admin.name}</strong>
              <span>{admin.email}</span>
            </div>
            <button type="button" className="ap-logout" title="Log out" aria-label="Log out" onClick={() => logout('You have logged out.')}>
              <Icon d={I.out} />
            </button>
          </div>
        </div>
      </aside>
      <div className="ap-scrim" onClick={() => setMenuOpen(false)} aria-hidden />

      <main className="ap-main">
        <Outlet context={{ token, counts, adsOff, billing, categories, refresh } satisfies PanelContext} />
      </main>
    </div>
  );
}
