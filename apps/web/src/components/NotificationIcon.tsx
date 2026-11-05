import { NotificationType } from '@/lib/types';

const PATHS: Record<NotificationType, { d: string; tone: string }> = {
  new_answer: { d: 'M4 5h16v11H9l-5 4z', tone: 'navy' },
  new_reply: { d: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', tone: 'navy' },
  best_answer: { d: 'M5 12l5 5L20 7', tone: 'navy' },
  like: {
    d: 'M12 20.5s-7.5-4.6-9.3-9.6C1.4 7.2 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.8 3.2 4.5 6.9-1.8 5-9.3 9.6-9.3 9.6z',
    tone: 'rose',
  },
  lawyer_approved: { d: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4', tone: 'navy' },
  lawyer_rejected: { d: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM10 10l4 4M14 10l-4 4', tone: 'amber' },
  campaign_approved: { d: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6', tone: 'navy' },
  campaign_rejected: { d: 'M4 10v4h3l5 4V6L7 10zM16 10l4 4M20 10l-4 4', tone: 'amber' },
  low_balance: { d: 'M3 7h18v12H3zM3 11h18M7 15h3', tone: 'amber' },
  payment_received: { d: 'M3 7h18v12H3zM3 11h18M14 15l2 2 3-3', tone: 'navy' },
  advertiser_approved: { d: 'M3 21h18M5 21V8l7-5 7 5v13M9 13l2 2 4-4', tone: 'navy' },
  advertiser_rejected: { d: 'M3 21h18M5 21V8l7-5 7 5v13M10 11l4 4M14 11l-4 4', tone: 'amber' },
  plan_started: { d: 'M4 7h16v12H4zM8 3v4M16 3v4M9 13l2 2 4-4', tone: 'navy' },
  plan_payment_failed: { d: 'M3 7h18v12H3zM3 11h18M14 14l4 4M18 14l-4 4', tone: 'amber' },
  plan_ended: { d: 'M4 7h16v12H4zM8 3v4M16 3v4M9 13h6', tone: 'amber' },
};

/** Used for any notification type this version of the site doesn't know yet (a bell) */
const FALLBACK = { d: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0', tone: 'navy' };

/** Small round icon for each kind of notification. */
export function NotificationIcon({ type }: { type: NotificationType }) {
  const p = PATHS[type] ?? FALLBACK;
  return (
    <span className={`notif-icon tone-${p.tone}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d={p.d} />
      </svg>
    </span>
  );
}