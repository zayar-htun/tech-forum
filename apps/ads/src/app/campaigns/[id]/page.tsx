'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AdPreview } from '@/components/AdPreview';
import { Alert, Button, ButtonLink, EmptyState } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { StatePill, ymdLabel } from '@/lib/campaign-format';
import { aed } from '@/lib/format';
import { Campaign, CampaignOptions } from '@/lib/types';
import { useApprovedAdvertiser } from '@/lib/use-advertiser';

/** /campaigns/:id — status, results, settings and the ad */
export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [banner, setBanner] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { gate, setGate, token } = useApprovedAdvertiser(
    async (t) => {
      const [options, campaign] = await Promise.all([
        api<CampaignOptions>('/campaigns/options', { token: t }),
        api<Campaign>(`/campaigns/${id}`, { token: t }),
      ]);
      return { options, campaign };
    },
    [id],
  );

  useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get('saved');
    if (saved === 'submitted') setBanner('Submitted for review. We’ll notify you as soon as it’s approved, usually within 1 working day.');
    if (saved === 'draft') setBanner('Saved as a draft. Submit it for review when you’re ready.');
    if (saved) router.replace(`/campaigns/${id}`);
  }, [id, router]);

  if (gate.kind === 'loading') return <p className="muted">Loading…</p>;
  if (gate.kind === 'blocked') {
    return (
      <EmptyState title={gate.title}>
        <p className="muted">{gate.text}</p>
        <ButtonLink href="/" variant="secondary">
          Back to Ads Manager
        </ButtonLink>
      </EmptyState>
    );
  }

  const { options: o, campaign: c } = gate.data;
  const adv = gate.advertiser;
  const setCampaign = (campaign: Campaign) => setGate({ ...gate, data: { ...gate.data, campaign } });

  async function act(action: 'pause' | 'resume' | 'delete') {
    if (action === 'delete' && !window.confirm('Delete this campaign? This cannot be undone.')) return;
    setBusy(true);
    setError('');
    setBanner('');
    try {
      if (action === 'delete') {
        await api(`/campaigns/${c.id}`, { method: 'DELETE', token });
        router.push('/?deleted=1');
        return;
      }
      setCampaign(await api<Campaign>(`/campaigns/${c.id}/${action}`, { method: 'POST', token }));
      setBanner(action === 'pause' ? 'Campaign paused. Your ad stops showing.' : 'Campaign resumed.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
    setBusy(false);
  }

  const obj = o.objectives.find((x) => x.value === c.objective)!;
  const names = (vals: string[], list: { value: string; label: string }[], all: string) =>
    vals.length ? vals.map((v) => list.find((x) => x.value === v)?.label ?? v).join(', ') : all;
  const cats = o.categories.map((x) => ({ value: x.slug, label: x.name }));
  const canDelete = ['draft', 'rejected', 'pending_review'].includes(c.status) && c.spent === 0;

  return (
    <>
      <div className="page-head camp-head">
        <div>
          <Link href="/" className="back-link">
            ← Ads Manager
          </Link>
          <div className="camp-title">
            <h1>{c.name}</h1>
            <StatePill state={c.state} />
          </div>
          <p>
            {o.billing === 'wallet' && `${c.objectiveLabel} · `}
            {ymdLabel(c.startDate)} → {c.endDate ? ymdLabel(c.endDate) : 'until paused'}
          </p>
        </div>
        <div className="camp-actions">
          {c.status === 'active' && (
            <Button variant="secondary" onClick={() => act('pause')} disabled={busy}>
              Pause
            </Button>
          )}
          {c.status === 'paused' && (
            <Button onClick={() => act('resume')} disabled={busy}>
              Resume
            </Button>
          )}
          {c.status !== 'ended' && <ButtonLink href={`/campaigns/${c.id}/edit`} variant="secondary">Edit</ButtonLink>}
          {canDelete && (
            <Button variant="ghost" onClick={() => act('delete')} disabled={busy}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {banner && <div className="billing-banner banner-ok" role="status">{banner}</div>}
      {error && <Alert>{error}</Alert>}
      {c.status === 'rejected' && (
        <div className="billing-banner banner-error">
          <strong>Not approved.</strong> {c.rejectionReason} <Link href={`/campaigns/${c.id}/edit`}>Edit and submit again</Link>
        </div>
      )}
      {c.status === 'draft' && (
        <div className="billing-banner banner-info">
          This is a draft. <Link href={`/campaigns/${c.id}/edit`}>Finish and submit it for review</Link>.
        </div>
      )}
      {c.state === 'no_plan' && (
        <div className="billing-banner banner-error">
          Approved, but you don&apos;t have an active monthly plan. <Link href="/plans">Choose a plan</Link> to start showing your ad.
        </div>
      )}
      {c.state === 'no_funds' && (
        <div className="billing-banner banner-error">
          Approved, but your balance is {aed(adv.balance)}. <Link href="/billing">Add funds</Link> to start showing your ad.
        </div>
      )}

      <div className="ads-summary camp-stats">
        {o.billing === 'wallet' && (
          <Stat label="Spent" value={aed(c.spent)} sub={c.totalBudget != null ? `of ${aed(c.totalBudget)}` : `${aed(c.dailyBudget)} a day max`} />
        )}
        <Stat label="Views" value={c.stats.impressions.toLocaleString('en-US')} />
        <Stat label="Clicks" value={c.stats.clicks.toLocaleString('en-US')} sub={`${c.stats.ctr}% click rate`} />
      </div>

      <div className="dash-grid">
        <div className="panel">
          <h3>Settings</h3>
          <dl className="review-rows one-col">
            {o.billing === 'wallet' && (
              <>
                <Row k="Goal" v={obj.label} />
                <Row k={obj.bidLabel} v={aed(c.bid)} />
                <Row k="Daily budget" v={aed(c.dailyBudget)} />
                <Row k="Total budget" v={c.totalBudget != null ? aed(c.totalBudget) : 'No limit'} />
              </>
            )}
            <Row k="Topics" v={names(c.targetCategories, cats, 'All topics')} />
            <Row k="Emirates" v={names(c.targetEmirates, o.emirates, 'All of the UAE')} />
            <Row k="Language" v={names(c.targetLanguages, o.languages, 'Any language')} />
            <Row k="Placements" v={names(c.placements, o.placements, '—')} />
          </dl>
        </div>
        <div className="panel">
          {c.ad ? (
            <AdPreview
              ad={{ ...c.ad, text: c.ad.text ?? '' }}
              placements={c.placements}
            />
          ) : (
            <p className="muted">This campaign has no ad yet.</p>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="panel">
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {sub && <span className="field-hint">{sub}</span>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
