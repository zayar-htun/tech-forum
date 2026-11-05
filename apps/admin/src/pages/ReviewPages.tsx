import { ReactNode, useCallback, useEffect, useState } from 'react';
import { AdCard } from '../components/AdCard';
import { usePanel } from '../components/Layout';
import { ReviewCard } from '../components/ReviewCard';
import { Alert, Button, EmptyState, Loading, Notice, PageHead } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { aed, list, nice, timeAgo } from '../lib/format';
import { PendingAdvertiser, PendingCampaign, PendingLawyer } from '../lib/types';

/** Load a review list; decide() removes the item and shows who was notified. */
function useReview<T>(path: string) {
  const { token, refresh } = usePanel();
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [off, setOff] = useState(false);

  const load = useCallback(() => {
    setError('');
    api<T[]>(path, { token })
      .then(setItems)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setOff(true);
        else setError((e as Error).message);
        setItems([]);
      });
  }, [path, token]);

  useEffect(load, [load]);

  const decide = async (url: string, keep: (x: T) => boolean, name: string, action: 'approve' | 'reject', reason?: string) => {
    setError('');
    setDone('');
    try {
      await api(url, { method: 'PATCH', body: reason ? { reason } : undefined, token });
      setItems((l) => l?.filter(keep) ?? null);
      setDone(`${name} was ${action === 'approve' ? 'approved' : 'rejected'}. They've been notified.`);
      refresh();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return { items, error, done, off, load, decide };
}

const Head = ({ title, lead, onRefresh }: { title: string; lead: string; onRefresh: () => void }) => (
  <PageHead
    title={title}
    lead={lead}
    actions={
      <Button variant="secondary" size="sm" onClick={onRefresh}>
        Refresh
      </Button>
    }
  />
);

const AdsOff = () => (
  <div className="qlist">
    <EmptyState title="Advertising is turned off">
      <p className="muted">Set ADS_ENABLED=true in the API's .env to use ads.</p>
    </EmptyState>
  </div>
);

// ---------------------------------------------------------------- ads

export function AdsReviewPage() {
  const { billing, categories } = usePanel();
  const r = useReview<PendingCampaign>('/campaigns/review/pending');
  const topics = (v: string[]) => (v.length ? v.map((s) => categories[s] ?? nice(s)).join(', ') : 'All topics');

  return (
    <>
      <Head title="Ads to review" lead="Open the link and check the ad before approving. The advertiser is emailed either way." onRefresh={r.load} />
      {r.error && <Alert>{r.error}</Alert>}
      {r.done && <Notice>{r.done}</Notice>}
      {r.off ? (
        <AdsOff />
      ) : r.items === null ? (
        <Loading />
      ) : r.items.length === 0 ? (
        <div className="qlist">
          <EmptyState title="No ads waiting for review" />
        </div>
      ) : (
        <div className="review-list">
          {r.items.map((c) => {
            const rows: [string, ReactNode][] = [
              [
                'Link (open and check it)',
                <a className="review-link" href={c.ad?.linkUrl} target="_blank" rel="noreferrer noopener">
                  {c.ad?.linkUrl}
                </a>,
              ],
            ];
            if (billing === 'wallet' && c.bid != null) {
              rows.push(['Goal', c.objectiveLabel]);
              rows.push(['Bid', `${aed(c.bid)} ${c.pricingType === 'cpc' ? 'per click' : 'per 1,000 views'}`]);
              if (c.dailyBudget != null) rows.push(['Budget', `${aed(c.dailyBudget)} a day${c.totalBudget != null ? `, ${aed(c.totalBudget)} total` : ''}`]);
            }
            rows.push(['Dates', `${c.startDate} → ${c.endDate ?? 'until paused'}`]);
            rows.push(['Topics', topics(c.targetCategories)]);
            rows.push(['Emirates', list(c.targetEmirates, 'All of the UAE')]);
            if (billing === 'wallet') rows.push(['Advertiser balance', aed(c.advertiser.balance)]);

            return (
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
                      {rows.map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                }
                onApprove={() => r.decide(`/campaigns/${c.id}/approve`, (x) => x.id !== c.id, `“${c.name}”`, 'approve')}
                onReject={(why) => r.decide(`/campaigns/${c.id}/reject`, (x) => x.id !== c.id, `“${c.name}”`, 'reject', why)}
              />
            );
          })}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- advertisers

export function AdvertisersPage() {
  const r = useReview<PendingAdvertiser>('/advertisers/pending');
  return (
    <>
      <Head title="Advertiser applications" lead="Call the contact and check the trade licence before approving." onRefresh={r.load} />
      {r.error && <Alert>{r.error}</Alert>}
      {r.done && <Notice>{r.done}</Notice>}
      {r.off ? (
        <AdsOff />
      ) : r.items === null ? (
        <Loading />
      ) : r.items.length === 0 ? (
        <div className="qlist">
          <EmptyState title="No advertiser applications waiting" />
        </div>
      ) : (
        <div className="review-list">
          {r.items.map((a) => (
            <ReviewCard
              key={a.userId}
              title={a.companyName}
              subtitle={`${a.businessTypeLabel}, applied ${timeAgo(a.appliedAt)}`}
              phone={a.contactPhone}
              rows={[
                ['Contact', `${a.contactName}${a.contactTitle ? `, ${a.contactTitle}` : ''}`],
                ['Trade licence', `${a.tradeLicenseNumber} (${a.tradeLicenseAuthority})`],
                [
                  'Website',
                  a.website ? (
                    <a href={a.website} target="_blank" rel="noreferrer noopener">
                      {a.website}
                    </a>
                  ) : (
                    '—'
                  ),
                ],
                ['Account', `${a.user.name}, ${a.user.email}`],
                ['Billing email', a.billingEmail],
                ['VAT TRN', a.vatNumber ?? '—'],
                ['Monthly spend', a.monthlyBudgetLabel ?? '—'],
                ['Wants to advertise', a.message ?? '—'],
              ]}
              onApprove={() => r.decide(`/advertisers/${a.userId}/approve`, (x) => x.userId !== a.userId, a.companyName, 'approve')}
              onReject={(why) => r.decide(`/advertisers/${a.userId}/reject`, (x) => x.userId !== a.userId, a.companyName, 'reject', why)}
            />
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- lawyers

export function LawyersPage() {
  const r = useReview<PendingLawyer>('/users/pending-lawyers');
  return (
    <>
      <Head title="Lawyer applications" lead="Call the lawyer and check the licence. Approving gives the Verified Lawyer badge." onRefresh={r.load} />
      {r.error && <Alert>{r.error}</Alert>}
      {r.done && <Notice>{r.done}</Notice>}
      {r.items === null ? (
        <Loading />
      ) : r.items.length === 0 ? (
        <div className="qlist">
          <EmptyState title="No lawyer applications waiting" />
        </div>
      ) : (
        <div className="review-list">
          {r.items.map((l) => (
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
              rejectLabel="Reject application"
              reasonHint="e.g. We couldn't confirm this licence number with the authority."
              onApprove={() => r.decide(`/users/${l.id}/verify`, (x) => x.id !== l.id, l.name, 'approve')}
              onReject={(why) => r.decide(`/users/${l.id}/reject-lawyer`, (x) => x.id !== l.id, l.name, 'reject', why)}
            />
          ))}
        </div>
      )}
    </>
  );
}
