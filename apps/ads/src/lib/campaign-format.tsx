import { CampaignState } from './types';

/** "https://www.primehomes.ae/offer?x=1" → "primehomes.ae" */
export function domainOf(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** "2026-11-03" → "3 Nov 2026" */
export function ymdLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Status pill for a campaign */
export const STATE: Record<CampaignState, { label: string; tone: 'live' | 'pending' | 'neutral' | 'bad' }> = {
  live: { label: 'Running', tone: 'live' },
  active: { label: 'Approved', tone: 'live' },
  scheduled: { label: 'Scheduled', tone: 'live' },
  pending_review: { label: 'In review', tone: 'pending' },
  draft: { label: 'Draft', tone: 'neutral' },
  paused: { label: 'Paused', tone: 'neutral' },
  ended: { label: 'Ended', tone: 'neutral' },
  budget_spent: { label: 'Budget spent', tone: 'neutral' },
  no_funds: { label: 'Add funds to run', tone: 'bad' },
  no_plan: { label: 'Choose a plan to run', tone: 'bad' },
  rejected: { label: 'Not approved', tone: 'bad' },
};

export function StatePill({ state }: { state: CampaignState }) {
  const s = STATE[state] ?? STATE.draft;
  return <span className={`pill pill-${s.tone}`}>{s.label}</span>;
}
