'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { timeAgo } from '@/lib/format';
import { NotificationItem, NotificationPage } from '@/lib/types';
import { NotificationIcon } from './NotificationIcon';

const POLL_MS = 60_000;

/** 🔔 in the header: unread count, and a dropdown with the latest notifications. */
export function NotificationBell() {
  const { token } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(() => {
    if (!token) return;
    api<{ count: number }>('/notifications/unread-count', { token })
      .then((r) => setUnread(r.count))
      .catch(() => {});
  }, [token]);

  // check now, every minute, when the tab gets focus, and on every page change
  useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, POLL_MS);
    window.addEventListener('focus', refreshCount);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', refreshCount);
    };
  }, [refreshCount, path]);

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setItems(null);
      try {
        setItems((await api<NotificationPage>('/notifications', { token })).items.slice(0, 8));
      } catch {
        setItems([]);
      }
    }
  }

  async function openItem(n: NotificationItem) {
    setOpen(false);
    if (!n.read) {
      setUnread((c) => Math.max(0, c - 1));
      api('/notifications/read', { method: 'POST', body: { ids: [n.id] }, token }).catch(() => {});
    }
    // Ads Manager links are full URLs; question links with #answer-… use a full page load
    // so the browser keeps the #answer part through the redirect to the full question address.
    if (n.link.startsWith('http') || n.link.includes('#')) window.location.href = n.link;
    else router.push(n.link);
  }

  async function markAll() {
    await api('/notifications/read', { method: 'POST', body: {}, token }).catch(() => {});
    setUnread(0);
    setItems((list) => list?.map((n) => ({ ...n, read: true })) ?? null);
  }

  if (!token) return null;

  return (
    <div className="bell" ref={box}>
      <button
        type="button"
        className="bell-btn"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="link-btn" onClick={markAll}>
                Mark all as read
              </button>
            )}
          </div>

          <div className="bell-list">
            {items === null && <p className="bell-empty">Loading…</p>}
            {items?.length === 0 && <p className="bell-empty">You&apos;re all caught up. New answers and replies will show here.</p>}
            {items?.map((n) => (
              <button key={n.id} type="button" className={`notif ${n.read ? '' : 'is-unread'}`} onClick={() => openItem(n)}>
                <NotificationIcon type={n.type} />
                <span className="notif-body">
                  <span className="notif-text">{n.text}</span>
                  <span className="notif-time">{timeAgo(n.updatedAt)}</span>
                </span>
                {!n.read && <span className="notif-dot" aria-label="Unread" />}
              </button>
            ))}
          </div>

          <Link href="/notifications" className="bell-foot" onClick={() => setOpen(false)}>
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
