'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApplyForm } from '@/components/ApplyForm';
import { Alert, Badge, Button, ButtonLink } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { aed } from '@/lib/format';
import { StatePill } from '@/lib/campaign-format';
import { Advertiser, Campaign, MyPlan } from '@/lib/types';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

type State =
  | { kind: 'loading' }
  | { kind: 'off' } // ADS_ENABLED is not true in the API
  | { kind: 'ready'; advertiser: Advertiser | null };

/**
 * Ads Manager home.
 *   logged out      → what it is + Get started / Log in
 *   no application  → start the application
 *   pending         → "we'll call you"
 *   rejected        → reason + apply again
 *   approved        → dashboard
 */
export default function AdsHome() {
  const { token, ready } = useAuth();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!ready) return;
    // Check advertising is switched on (public endpoint), then load my account if logged in.
    api('/advertisers/options')
      .then(async () => {
        if (!token) return setState({ kind: 'ready', advertiser: null });
        const r = await api<{ advertiser: Advertiser | null }>('/advertisers/me', { token });
        setState({ kind: 'ready', advertiser: r.advertiser });
      })
      .catch((e) => setState(e instanceof ApiError && e.status === 404 ? { kind: 'off' } : { kind: 'ready', advertiser: null }));
  }, [ready, token]);

  if (state.kind === 'loading') return <p className="muted">Loading…</p>;

  if (state.kind === 'off') {
    return (
      <div className="auth">
        <div className="auth-panel">
          <h1>Advertising is paused</h1>
          <p className="auth-lead">We&apos;re not taking new advertisers right now. Please check back soon.</p>
        </div>
      </div>
    );
  }

  const adv = state.advertiser;
  const setAdv = (a: Advertiser) => setState({ kind: 'ready', advertiser: a });

  if (adv?.status === 'approved') return <Dashboard adv={adv} />;

  return (
    <div className="advertise">
      <section className="adv-hero">
        <h1>Reach people looking for legal help in the UAE.</h1>
        <p className="hero-lead">
          Show your business next to questions about property, work, family and company setup on LegalForum. You only
          pay for the clicks or views you get, from a prepaid balance.
        </p>
        <ol className="adv-steps">
          <li>
            <strong>Apply</strong>
            <span>Create an account and tell us about your company. It takes about 3 minutes.</span>
          </li>
          <li>
            <strong>We verify your business</strong>
            <span>Our team calls you and checks your trade licence, usually within 2 working days.</span>
          </li>
          <li>
            <strong>Create ads</strong>
            <span>Top up your balance, pick topics and emirates, and go live after a quick ad review.</span>
          </li>
        </ol>
      </section>

      {!token && (
        <div className="panel adv-cta">
          <h3>Get started</h3>
          <p className="muted">Create a free Ads account, then fill in your company details.</p>
          <div className="form-actions">
            <ButtonLink href="/register">Create an Ads account</ButtonLink>
            <ButtonLink href="/login" variant="secondary">
              Log in
            </ButtonLink>
          </div>
        </div>
      )}

      {adv?.status === 'pending' && (
        <div className="status-card status-pending adv-status">
          <Badge tone="pending">Application received</Badge>
          <p>
            Thanks, <strong>{adv.companyName}</strong>. You applied on {formatDate(adv.appliedAt)}. Our team will call{' '}
            <strong>{adv.contactName}</strong> on <strong>{adv.contactPhone}</strong> to verify your business.
            You&apos;ll get an email when your account is approved.
          </p>
        </div>
      )}

      {adv?.status === 'suspended' && <Alert>Your advertiser account is suspended. Please contact us.</Alert>}

      {token && (!adv || adv.status === 'rejected') && !applying && (
        <div className="panel adv-cta">
          {adv?.status === 'rejected' && (
            <Alert>
              Your last application wasn&apos;t approved{adv.rejectionReason ? `: ${adv.rejectionReason}` : '.'} You can
              correct the details and apply again.
            </Alert>
          )}
          <h3>{adv?.status === 'rejected' ? 'Apply again' : 'Tell us about your company'}</h3>
          <p className="muted">Have your trade licence number and billing details ready.</p>
          <div>
            <Button onClick={() => setApplying(true)}>Start application</Button>
          </div>
        </div>
      )}

      {applying && token && (
        <ApplyForm
          token={token}
          previous={adv ?? null}
          onDone={(a) => {
            setAdv(a);
            setApplying(false);
            window.scrollTo({ top: 0 });
          }}
          onCancel={() => setApplying(false)}
        />
      )}
    </div>
  );
}

function Dashboard({ adv }: { adv: Advertiser }) {
  const { token } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [mine, setMine] = useState<MyPlan | null>(null);

  useEffect(() => {
    api<Campaign[]>('/campaigns', { token }).then(setCampaigns).catch(() => setCampaigns([]));
    api<MyPlan>('/advertisers/me/plan', { token }).then(setMine).catch(() => undefined);
  }, [token]);
  const sub = mine?.subscription && mine.subscription.status !== 'canceled' ? mine.subscription : null;

  const running = campaigns?.filter((c) => c.state === 'live').length ?? 0;
  // "+ Create ad" only when a new ad can actually run:
  //   wallet mode → money in the balance
  //   plans       → a paid, active plan with a free slot (e.g. Starter: fewer than 3 live ads)
  const max = sub?.plan.maxActiveAds ?? null;
  const planFull = !!sub?.usable && max != null && (mine?.liveAds ?? 0) >= max;
  const canCreate = mine == null ? false : mine.mode === 'wallet' ? adv.balance > 0 : !!sub?.usable && !planFull;
  return (
    <>
      <div className="page-head camp-head">
        <div>
          <h1>Ads Manager</h1>
          <p>{adv.companyName}</p>
        </div>
        {canCreate && (
          <div className="camp-actions">
            <ButtonLink href="/campaigns/new">+ Create ad</ButtonLink>
          </div>
        )}
        {planFull && (
          <div className="camp-actions plan-full">
            <span className="field-hint">
              All {max} live ads of your {sub!.plan.name} plan are in use. Pause one, or upgrade for more.
            </span>
            <ButtonLink href="/plans" variant="secondary">
              Upgrade plan
            </ButtonLink>
          </div>
        )}
      </div>
      <div className="ads-summary">
        {mine?.mode !== 'wallet' ? (
          <div className={`panel ${sub?.status === 'past_due' ? 'is-bad' : ''}`}>
            <span className="stat-label">Plan</span>
            <strong className="stat-value">{sub ? sub.plan.name : 'No plan yet'}</strong>
            <span className="field-hint">
              {!sub
                ? 'Choose a monthly plan to run your ads.'
                : sub.status === 'past_due'
                  ? 'Payment failed: ads paused.'
                  : `${mine?.liveAds ?? 0}${sub.plan.maxActiveAds != null ? ` of ${sub.plan.maxActiveAds}` : ''} live ads`}
            </span>
            <div className="balance-actions">
              <ButtonLink href="/plans" size="sm" variant={sub ? 'secondary' : 'primary'}>
                {sub ? 'Change plan' : 'Choose a plan'}
              </ButtonLink>
              <ButtonLink href="/billing" size="sm" variant="secondary">
                Invoices
              </ButtonLink>
            </div>
          </div>
        ) : (
          <div className="panel">
            <span className="stat-label">Balance</span>
            <strong className="stat-value">{aed(adv.balance)}</strong>
            <div className="balance-actions">
              <ButtonLink href="/billing" size="sm">
                Add funds
              </ButtonLink>
              <ButtonLink href="/billing" size="sm" variant="secondary">
                Invoices
              </ButtonLink>
            </div>
          </div>
        )}
        <div className="panel">
          <span className="stat-label">Campaigns</span>
          <strong className="stat-value">{campaigns?.length ?? '–'}</strong>
          <span className="field-hint">{running} running now</span>
        </div>
        <div className="panel">
          <span className="stat-label">Account</span>
          <Badge tone="verified">✓ Approved advertiser</Badge>
          <span className="field-hint">
            Trade licence {adv.tradeLicenseNumber}. To change company details, contact our team.
          </span>
        </div>
      </div>

      <section className="panel camp-list">
        <h3>Campaigns</h3>
        {campaigns === null ? (
          <p className="muted">Loading…</p>
        ) : campaigns.length === 0 ? (
          <div className="camp-empty">
            <strong>Create your first ad</strong>
            <p className="muted">
              {mine?.mode !== 'wallet' && !sub
                ? 'Choose a monthly plan, then create your ad: pick topics and emirates and design it. It takes about 5 minutes.'
                : 'Pick a goal, choose topics and emirates, and design your ad. It takes about 5 minutes.'}
            </p>
            {canCreate && <ButtonLink href="/campaigns/new">+ Create ad</ButtonLink>}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="pay-table camp-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  {mine?.mode === 'wallet' && <th className="num">Daily budget</th>}
                  {mine?.mode === 'wallet' && <th className="num">Spent</th>}
                  <th className="num">Views</th>
                  <th className="num">Clicks</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Campaign" className="camp-cell">
                      <Link href={`/campaigns/${c.id}`}>{c.name}</Link>
                      <span>{c.ad?.headline ?? c.objectiveLabel}</span>
                    </td>
                    <td data-label="Status">
                      <StatePill state={c.state} />
                    </td>
                    {mine?.mode === 'wallet' && <td data-label="Daily budget" className="num">{aed(c.dailyBudget)}</td>}
                    {mine?.mode === 'wallet' && <td data-label="Spent" className="num">{aed(c.spent)}</td>}
                    <td data-label="Views" className="num">{c.stats.impressions.toLocaleString('en-US')}</td>
                    <td data-label="Clicks" className="num">{c.stats.clicks.toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}