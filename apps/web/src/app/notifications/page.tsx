'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { NotificationIcon } from '@/components/NotificationIcon';
import { Alert, Button, ButtonLink, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { timeAgo } from '@/lib/format';
import { NotificationItem, NotificationPage, NotificationSetting } from '@/lib/types';

type Tab = 'all' | 'unread';

export default function NotificationsPage() {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('all');
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (before?: string) => {
      if (!token) return;
      const q = new URLSearchParams();
      if (tab === 'unread') q.set('unread', 'true');
      if (before) q.set('before', before);
      const page = await api<NotificationPage>(`/notifications?${q}`, { token });
      setItems((list) => (before && list ? [...list, ...page.items] : page.items));
      setNextBefore(page.nextBefore);
    },
    [token, tab],
  );

  useEffect(() => {
    setItems(null);
    load().catch((e) => setError((e as Error).message));
  }, [load]);

  if (ready && !token) {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Notifications</h1>
          <p className="auth-lead">Log in to see answers, replies and likes on your posts.</p>
          <div style={{ marginTop: 24 }}>
            <ButtonLink href="/login?next=/notifications">Log in</ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  async function open(n: NotificationItem) {
    if (!n.read) await api('/notifications/read', { method: 'POST', body: { ids: [n.id] }, token }).catch(() => {});
    // Ads Manager links are full URLs; question links with #answer-… use a full page load
    // so the browser keeps the #answer part through the redirect to the full question address.
    if (n.link.startsWith('http') || n.link.includes('#')) window.location.href = n.link;
    else router.push(n.link);
  }

  async function markAll() {
    await api('/notifications/read', { method: 'POST', body: {}, token });
    setItems((list) => (tab === 'unread' ? [] : list?.map((n) => ({ ...n, read: true })) ?? null));
  }

  async function more() {
    if (!nextBefore) return;
    setLoadingMore(true);
    await load(nextBefore).catch((e) => setError((e as Error).message));
    setLoadingMore(false);
  }

  const hasUnread = items?.some((n) => !n.read);

  return (
    <>
      <div className="page-head">
        <h1>Notifications</h1>
        <p>Answers, replies and likes on your posts, and updates about your account.</p>
      </div>

      <div className="ask-grid">
        <section>
          <div className="list-head">
            <div className="sort" role="group" aria-label="Show">
              {(['all', 'unread'] as const).map((t) => (
                <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t === 'all' ? 'All' : 'Unread'}
                </button>
              ))}
            </div>
            {hasUnread && (
              <Button variant="ghost" size="sm" onClick={markAll}>
                Mark all as read
              </Button>
            )}
          </div>

          {error && <Alert>{error}</Alert>}

          <div className="qlist">
            {items === null && <p className="bell-empty">Loading…</p>}
            {items?.length === 0 && (
              <EmptyState title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'}>
                <p>When someone answers, replies to or likes your posts, you&apos;ll see it here.</p>
              </EmptyState>
            )}
            {items?.map((n) => (
              <button key={n.id} type="button" className={`notif notif-row ${n.read ? '' : 'is-unread'}`} onClick={() => open(n)}>
                <NotificationIcon type={n.type} />
                <span className="notif-body">
                  <span className="notif-text">{n.text}</span>
                  <span className="notif-time">{timeAgo(n.updatedAt)}</span>
                </span>
                {!n.read && <span className="notif-dot" aria-label="Unread" />}
              </button>
            ))}
          </div>

          {nextBefore && (
            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <Button variant="secondary" onClick={more} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Show older'}
              </Button>
            </div>
          )}
        </section>

        <aside className="side">
          <Settings token={token} />
        </aside>
      </div>
    </>
  );
}

function Settings({ token }: { token: string | null }) {
  const [rows, setRows] = useState<NotificationSetting[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    api<NotificationSetting[]>('/notifications/settings', { token })
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [token]);

  async function change(row: NotificationSetting, field: 'inApp' | 'email', value: boolean) {
    setRows((list) => list?.map((r) => (r.type === row.type ? { ...r, [field]: value } : r)) ?? null);
    try {
      await api(`/notifications/settings/${row.type}`, { method: 'PATCH', body: { [field]: value }, token });
    } catch (e) {
      setError((e as Error).message);
      setRows((list) => list?.map((r) => (r.type === row.type ? { ...r, [field]: !value } : r)) ?? null);
    }
  }

  // the API only returns advertiser options to approved advertisers
  const visible = rows?.filter((r) => !r.locked);

  return (
    <div className="panel">
      <h3>Notification settings</h3>
      {error && <Alert>{error}</Alert>}
      {!rows && <p className="muted">Loading…</p>}
      {visible && (
        <table className="settings-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Notify me when</span>
              </th>
              <th scope="col">On site</th>
              <th scope="col">Email</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.type}>
                <th scope="row">{r.label}</th>
                <td>
                  <input type="checkbox" className="check" checked={r.inApp} onChange={(e) => change(r, 'inApp', e.target.checked)} aria-label={`${r.label}: show on site`} />
                </td>
                <td>
                  <input type="checkbox" className="check" checked={r.email} onChange={(e) => change(r, 'email', e.target.checked)} aria-label={`${r.label}: send email`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="field-hint" style={{ marginTop: 12 }}>
        Important account updates, like your lawyer badge decision, are always sent.
      </p>
    </div>
  );
}
