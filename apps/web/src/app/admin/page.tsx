'use client';

import { ReactNode, useCallback, useEffect, useState } from 'react';
import { AdCard } from '@/components/AdCard';
import { BillingAdmin } from '@/components/BillingAdmin';
import { PlansAdmin } from '@/components/PlansAdmin';
import { Alert, Badge, Button, ButtonLink, EmptyState, Textarea } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { timeAgo } from '@/lib/format';
import { PendingAdvertiser, PendingCampaign, PendingLawyer } from '@/lib/types';

type Tab = 'ads' | 'advertisers' | 'lawyers' | 'plans' | 'billing';

const aed = (n: number) => `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "ras_al_khaimah" → "Ras Al Khaimah" */
const nice = (slug: string) => slug.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const list = (v: string[], all: string) => (v.length ? v.map(nice).join(', ') : all);

/** /admin — review ads, and lawyer and advertiser applications (after calling them). */
export default function AdminPage() {
  const { token, ready, user } = useAuth();
  const [tab, setTab] = useState<Tab>('ads');
  const [campaigns, setCampaigns] = useState<PendingCampaign[] | null>(null);
  const [advertisers, setAdvertisers] = useState<PendingAdvertiser[] | null>(null);
  const [lawyers, setLawyers] = useState<PendingLawyer[] | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [adsOff, setAdsOff] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    // Load each list on its own, so lawyer reviews still work when advertising is turned off.
    api<PendingLawyer[]>('/users/pending-lawyers', { token })
      .then(setLawyers)
      .catch((e) => setError((e as Error).message));
    api<PendingAdvertiser[]>('/advertisers/pending', { token })
      .then((a) => {
        setAdsOff(false);
        setAdvertisers(a);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) {
          setAdsOff(true);
          setAdvertisers([]);
          setCampaigns([]);
          setTab('lawyers');
        } else setError((e as Error).message);
      });
    api<PendingCampaign[]>('/campaigns/review/pending', { token })
      .then(setCampaigns)
      .catch((e) => (e instanceof ApiError && e.status === 404 ? setCampaigns([]) : setError((e as Error).message)));
  }, [token]);

  useEffect(() => {
    if (user?.role === 'admin') load();
  }, [load, user?.role]);

  if (ready && (!user || user.role !== 'admin')) {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Admin</h1>
          <p className="auth-lead">This page is only for LegalForum admins.</p>
          <div style={{ marginTop: 24 }}>
            <ButtonLink href={user ? '/' : '/login?next=/admin'}>{user ? 'Back to questions' : 'Log in'}</ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  async function decide(kind: Tab, userId: string, name: string, action: 'approve' | 'reject', reason?: string) {
    setError('');
    setDone('');
    try {
      if (kind === 'ads') {
        await api(`/campaigns/${userId}/${action}`, { method: 'PATCH', body: reason ? { reason } : undefined, token });
        setCampaigns((l) => l?.filter((x) => x.id !== userId) ?? null);
      } else if (kind === 'advertisers') {
        await api(`/advertisers/${userId}/${action}`, { method: 'PATCH', body: reason ? { reason } : undefined, token });
        setAdvertisers((l) => l?.filter((x) => x.userId !== userId) ?? null);
      } else {
        await api(action === 'approve' ? `/users/${userId}/verify` : `/users/${userId}/reject-lawyer`, { method: 'PATCH', body: reason ? { reason } : undefined, token });
        setLawyers((l) => l?.filter((x) => x.id !== userId) ?? null);
      }
      setDone(`${name} was ${action === 'approve' ? 'approved' : 'rejected'}. They've been notified.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Admin</h1>
        <p>Check each ad and its link before approving. Call each applicant and check their licence. Everyone is notified either way.</p>
      </div>

      <div className="list-head">
        <div className="sort" role="group" aria-label="Applications">
          {!adsOff && (
            <button type="button" aria-pressed={tab === 'ads'} onClick={() => setTab('ads')}>
              Ads {campaigns ? `(${campaigns.length})` : ''}
            </button>
          )}
          {!adsOff && (
            <button type="button" aria-pressed={tab === 'advertisers'} onClick={() => setTab('advertisers')}>
              Advertisers {advertisers ? `(${advertisers.length})` : ''}
            </button>
          )}
          <button type="button" aria-pressed={tab === 'lawyers'} onClick={() => setTab('lawyers')}>
            Lawyers {lawyers ? `(${lawyers.length})` : ''}
          </button>
          {!adsOff && (
            <button type="button" aria-pressed={tab === 'plans'} onClick={() => setTab('plans')}>
              Ad plans
            </button>
          )}
          {!adsOff && (
            <button type="button" aria-pressed={tab === 'billing'} onClick={() => setTab('billing')}>
              Billing
            </button>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={load}>
          Refresh
        </Button>
      </div>

      {error && <Alert>{error}</Alert>}
      {done && (
        <p className="notice" role="status">
          {done}
        </p>
      )}

      {tab === 'plans' && token && <PlansAdmin token={token} />}
      {tab === 'billing' && token && <BillingAdmin token={token} />}

      <div className="review-list">
        {tab === 'ads' &&
          (campaigns === null ? (
            <p className="muted">Loading…</p>
          ) : campaigns.length === 0 ? (
            <div className="qlist">
              <EmptyState title="No ads waiting for review" />
            </div>
          ) : (
            campaigns.map((c) => (
              <ReviewCard
                key={c.id}
                title={c.name}
                subtitle={`${c.advertiser.companyName}, submitted ${timeAgo(c.submittedAt)}`}
                phone={c.advertiser.contactPhone}
                rows={[]}
                approveLabel="Approve ad"
                rejectLabel="Reject ad"
                reasonHint="e.g. The headline promises a guaranteed court result, which is not allowed."
                body={
                  <div className="review-ad">
                    {c.ad ? <AdCard ad={c.ad} /> : <p className="muted">No ad in this campaign.</p>}
                    <dl className="review-rows">
                      {(
                        [
                          ['Link (open and check it)', <a key="l" className="review-link" href={c.ad?.linkUrl} target="_blank" rel="noreferrer noopener">{c.ad?.linkUrl}</a>],
                          ['Goal', c.objectiveLabel],
                          ['Bid', `${aed(c.bid)} ${c.pricingType === 'cpc' ? 'per click' : 'per 1,000 views'}`],
                          ['Budget', `${aed(c.dailyBudget)} a day${c.totalBudget != null ? `, ${aed(c.totalBudget)} total` : ''}`],
                          ['Dates', `${c.startDate} → ${c.endDate ?? 'until paused'}`],
                          ['Topics', list(c.targetCategories, 'All topics')],
                          ['Emirates', list(c.targetEmirates, 'All of the UAE')],
                          ['Advertiser balance', aed(c.advertiser.balance)],
                        ] as [string, ReactNode][]
                      ).map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                }
                onApprove={() => decide('ads', c.id, `“${c.name}”`, 'approve')}
                onReject={(r) => decide('ads', c.id, `“${c.name}”`, 'reject', r)}
              />
            ))
          ))}

        {tab === 'advertisers' &&
          (advertisers === null ? (
            <p className="muted">Loading…</p>
          ) : advertisers.length === 0 ? (
            <div className="qlist">
              <EmptyState title="No advertiser applications waiting" />
            </div>
          ) : (
            advertisers.map((a) => (
              <ReviewCard
                key={a.userId}
                title={a.companyName}
                subtitle={`${a.businessTypeLabel}, applied ${timeAgo(a.appliedAt)}`}
                phone={a.contactPhone}
                rows={[
                  ['Contact', `${a.contactName}${a.contactTitle ? `, ${a.contactTitle}` : ''}`],
                  ['Trade licence', `${a.tradeLicenseNumber} (${a.tradeLicenseAuthority})`],
                  ['Website', a.website ?? '—'],
                  ['Account', `${a.user.name}, ${a.user.email}`],
                  ['Billing email', a.billingEmail],
                  ['VAT TRN', a.vatNumber ?? '—'],
                  ['Monthly spend', a.monthlyBudgetLabel ?? '—'],
                  ['Wants to advertise', a.message ?? '—'],
                ]}
                onApprove={() => decide('advertisers', a.userId, a.companyName, 'approve')}
                onReject={(r) => decide('advertisers', a.userId, a.companyName, 'reject', r)}
              />
            ))
          ))}

        {tab === 'lawyers' &&
          (lawyers === null ? (
            <p className="muted">Loading…</p>
          ) : lawyers.length === 0 ? (
            <div className="qlist">
              <EmptyState title="No lawyer applications waiting" />
            </div>
          ) : (
            lawyers.map((l) => (
              <ReviewCard
                key={l.id}
                title={l.name}
                subtitle={`Lawyer badge, applied ${timeAgo(l.profile.updatedAt)}`}
                phone={l.phone ?? ''}
                rows={[
                  ['Email', l.email],
                  ['Licence', `${l.profile.licenseNumber ?? '—'} (${l.profile.licenseAuthority ?? '—'})`],
                  ['Firm', l.profile.firmName ?? '—'],
                  ['Experience', l.profile.yearsExperience != null ? `${l.profile.yearsExperience} years` : '—'],
                  ['Practice areas', l.profile.practiceAreas.join(', ') || '—'],
                ]}
                onApprove={() => decide('lawyers', l.id, l.name, 'approve')}
                onReject={(r) => decide('lawyers', l.id, l.name, 'reject', r)}
              />
            ))
          ))}
      </div>
    </>
  );
}

function ReviewCard({
  title,
  subtitle,
  phone,
  rows,
  body,
  approveLabel = 'Approve',
  rejectLabel = 'Reject application',
  reasonHint = "e.g. The trade licence number doesn't match the company name.",
  onApprove,
  onReject,
}: {
  title: string;
  subtitle: string;
  phone: string;
  rows: [string, string][];
  body?: ReactNode;
  approveLabel?: string;
  rejectLabel?: string;
  reasonHint?: string;
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <article className="review-card">
      <header className="review-head">
        <div>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>
        <Badge tone="pending">Waiting for review</Badge>
      </header>

      {phone && (
        <a className="review-call" href={`tel:${phone.replace(/[ -]/g, '')}`}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          </svg>
          Call {phone}
        </a>
      )}

      {body}
      {rows.length > 0 && <dl className="review-rows">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>}

      {rejecting ? (
        <div className="review-reject">
          <label className="field-label" htmlFor={`reason-${title}`}>
            Reason (they will see this)
          </label>
          <Textarea id={`reason-${title}`} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={reasonHint} maxLength={300} />
          <div className="form-actions">
            <Button variant="secondary" disabled={busy || reason.trim().length < 3} onClick={() => run(() => onReject(reason.trim()))}>
              {busy ? 'Saving…' : rejectLabel}
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <Button disabled={busy} onClick={() => run(onApprove)}>
            {busy ? 'Saving…' : approveLabel}
          </Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>
            Reject…
          </Button>
        </div>
      )}
    </article>
  );
}
