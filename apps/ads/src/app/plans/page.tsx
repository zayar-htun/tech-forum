'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AddCardForm } from '@/components/CardManager';
import { Alert, Button, ButtonLink, EmptyState } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { aed } from '@/lib/format';
import { completePayment, PayOutcome } from '@/lib/stripe';
import { MyPlan, Plan, PlansInfo } from '@/lib/types';
import { useApprovedAdvertiser } from '@/lib/use-advertiser';

type Data = { info: PlansInfo; mine: MyPlan; topics: { slug: string; name: string }[] };
type Banner = { tone: 'ok' | 'info' | 'error'; text: string } | null;

const longDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }) : '';

function features(p: Plan, topicName: (s: string) => string, sponsorTopic?: string | null) {
  return [
    p.maxActiveAds == null ? 'Unlimited live ads' : `${p.maxActiveAds} live ads at a time`,
    p.exclusiveTopic
      ? `Owns 1 topic${sponsorTopic ? ` (${topicName(sponsorTopic)})` : ''}: only your ads show there`
      : p.maxTopics == null
        ? 'All topics'
        : `Up to ${p.maxTopics} topic${p.maxTopics === 1 ? '' : 's'} per ad`,
    p.exclusiveTopic ? 'Also shown on the home feed' : p.weight === 1 ? 'Standard share of ad views' : `${p.weight}× the views of Starter`,
    'Ad review, stats, monthly tax invoice',
  ];
}

/**
 * /plans — choose, switch or cancel a monthly ad package.
 * Payment happens here with the saved card (no Stripe page); the bank may show 3-D Secure.
 */
export default function PlansPage() {
  const [banner, setBanner] = useState<Banner>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<Plan | null>(null);
  const { gate, setGate, token } = useApprovedAdvertiser<Data>(async (t) => {
    const [info, mine, topics] = await Promise.all([
      api<PlansInfo>('/ad-plans'),
      api<MyPlan>('/advertisers/me/plan', { token: t }),
      api<{ slug: string; name: string }[]>('/categories'),
    ]);
    return { info, mine, topics };
  });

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

  const { info, mine, topics } = gate.data;
  const topicName = (slug: string) => topics.find((t) => t.slug === slug)?.name ?? slug;
  const sub = mine.subscription;
  const current = sub && sub.status !== 'canceled' ? sub : null;

  async function reload(text?: string, tone: 'ok' | 'info' = 'ok') {
    const [mine2, info2] = await Promise.all([api<MyPlan>('/advertisers/me/plan', { token }), api<PlansInfo>('/ad-plans')]);
    if (gate.kind === 'ready') setGate({ ...gate, data: { ...gate.data, mine: mine2, info: info2 } });
    if (text) setBanner({ tone, text });
  }

  if (info.mode !== 'plans') {
    return (
      <EmptyState title="Monthly plans are turned off">
        <p className="muted">Ads are paid from your prepaid balance instead.</p>
        <ButtonLink href="/billing">Go to Billing</ButtonLink>
      </EmptyState>
    );
  }

  async function run(action: () => Promise<PayOutcome>, done: (o: PayOutcome) => string) {
    setBusy(true);
    setBanner(null);
    try {
      const outcome = await completePayment(await action(), token!);
      await reload(done(outcome));
      return true;
    } catch (e) {
      setBanner({ tone: 'error', text: e instanceof ApiError ? e.message : 'Something went wrong' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function setCancel(cancel: boolean) {
    if (cancel && !window.confirm(`Cancel your plan? Your ads keep running until ${longDate(current?.currentPeriodEnd ?? null)}, then stop.`)) return;
    setBusy(true);
    try {
      await api('/advertisers/me/plan/cancel', { method: 'POST', token, body: { cancel } });
      await reload(cancel ? `Your plan will end on ${longDate(current?.currentPeriodEnd ?? null)}. You can undo this until then.` : 'Your plan will keep renewing.');
    } catch (e) {
      setBanner({ tone: 'error', text: e instanceof ApiError ? e.message : 'Something went wrong' });
    }
    setBusy(false);
  }

  const payNow = () =>
    run(
      () => api<PayOutcome>('/advertisers/me/plan/pay-now', { method: 'POST', token }),
      () => 'Payment received. Your ads are running again, and the tax invoice is on its way by email.',
    );

  const keepCurrent = () =>
    run(
      () => api<PayOutcome>('/advertisers/me/plan/change', { method: 'POST', token, body: { plan: current!.plan.slug } }),
      () => `You'll stay on ${current!.plan.name}.`,
    );

  return (
    <>
      <div className="page-head">
        <Link href="/" className="back-link">
          ← Ads Manager
        </Link>
        <h1>Plans</h1>
        <p>
          One monthly price, no per-click charges. Prices exclude {info.vatPercent}% VAT. Cancel anytime: your ads run until the
          end of the month you paid for.
        </p>
      </div>

      {banner && (
        <div className={`billing-banner banner-${banner.tone}`} role="status">
          {banner.text}
        </div>
      )}

      {current && (
        <section className={`panel current-plan ${current.status === 'past_due' ? 'is-bad' : ''}`}>
          <div>
            <span className="stat-label">Your plan</span>
            <h2>
              {current.plan.name} <span className="current-price">{aed(current.plan.priceAed)} / month</span>
            </h2>
            <p className="muted">
              {current.status === 'past_due' ? (
                <>
                  Your renewal payment of {aed(current.amountDue ?? 0)} failed, so your ads are paused.
                  {current.nextRetryAt && ` We'll try your card again on ${longDate(current.nextRetryAt)}.`}
                </>
              ) : current.cancelAtPeriodEnd ? (
                `Cancelled. Your ads run until ${longDate(current.currentPeriodEnd)}.`
              ) : current.pendingPlan ? (
                `Changes to ${current.pendingPlan.name} on ${longDate(current.currentPeriodEnd)}.`
              ) : (
                `Renews on ${longDate(current.currentPeriodEnd)} with ${mine.card?.replace(/ \(\d\d\/\d\d\)$/, '') ?? 'your card'}.`
              )}
              {current.sponsorTopic && ` You sponsor ${topicName(current.sponsorTopic)}.`}
            </p>
          </div>
          <div className="current-usage">
            <span className="stat-label">Live ads</span>
            <strong>
              {mine.liveAds}
              {current.plan.maxActiveAds != null && <span> of {current.plan.maxActiveAds}</span>}
            </strong>
            {current.plan.maxActiveAds != null && (
              <span className="usage-bar" aria-hidden>
                <i style={{ width: `${Math.min(100, (mine.liveAds / current.plan.maxActiveAds) * 100)}%` }} />
              </span>
            )}
          </div>
          <div className="current-actions">
            {current.status === 'past_due' && (
              <>
                <Button onClick={payNow} disabled={busy}>
                  {busy ? 'Paying…' : `Pay ${aed(current.amountDue ?? 0)} now`}
                </Button>
                <ButtonLink href="/billing#cards" variant="secondary">
                  Change card
                </ButtonLink>
              </>
            )}
            {current.status === 'active' && current.pendingPlan && (
              <Button variant="secondary" onClick={keepCurrent} disabled={busy}>
                Keep {current.plan.name}
              </Button>
            )}
            {current.status === 'active' &&
              (current.cancelAtPeriodEnd ? (
                <Button onClick={() => setCancel(false)} disabled={busy}>
                  Keep my plan
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => setCancel(true)} disabled={busy}>
                  Cancel plan
                </Button>
              ))}
          </div>
        </section>
      )}

      <div className="plan-grid">
        {info.plans.map((p) => {
          const isCurrent = current?.plan.id === p.id;
          const isPending = current?.pendingPlan?.id === p.id;
          return (
            <article key={p.id} className={`plan-card ${isCurrent ? 'is-current' : ''} ${p.slug === 'growth' && !current ? 'is-popular' : ''}`}>
              {p.slug === 'growth' && !current && <span className="plan-flag">Most popular</span>}
              {isCurrent && <span className="plan-flag">Your plan</span>}
              {isPending && <span className="plan-flag plan-flag-next">From {longDate(current!.currentPeriodEnd)}</span>}
              <h3>{p.name}</h3>
              <p className="plan-price">
                <strong>{aed(p.priceAed).replace('.00', '')}</strong> / month
              </p>
              <p className="plan-desc">{p.description}</p>
              <ul className="plan-features">
                {features(p, topicName, isCurrent ? current?.sponsorTopic : null).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <Button
                block
                variant={isCurrent || isPending ? 'secondary' : 'primary'}
                disabled={isCurrent || isPending || busy || current?.status === 'past_due'}
                onClick={() => setPaying(p)}
              >
                {isCurrent ? 'Current plan' : isPending ? 'Starts next month' : current ? `Switch to ${p.name}` : `Choose ${p.name}`}
              </Button>
            </article>
          );
        })}
      </div>
      <p className="field-hint plan-note">
        Card payments are processed securely by Stripe. Your tax invoice (with your TRN) is emailed after every payment and is
        always in <Link href="/billing">Billing</Link>.
      </p>

      {paying && (
        <PayDialog
          plan={paying}
          info={info}
          mine={mine}
          topics={topics}
          token={token!}
          onClose={() => setPaying(null)}
          onDone={async (text) => {
            setPaying(null);
            await reload(text);
          }}
        />
      )}
    </>
  );
}

/**
 * Pay for a plan here, with the saved card or a new one. Shows exactly what is charged today.
 * Downgrades: nothing to pay, starts at the next renewal.
 */
function PayDialog({
  plan,
  info,
  mine,
  topics,
  token,
  onClose,
  onDone,
}: {
  plan: Plan;
  info: PlansInfo;
  mine: MyPlan;
  topics: { slug: string; name: string }[];
  token: string;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const current = mine.subscription && mine.subscription.status !== 'canceled' ? mine.subscription : null;
  const [card, setCard] = useState(mine.card);
  const [newCard, setNewCard] = useState(!mine.card);
  const [topic, setTopic] = useState(current?.sponsorTopic ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const vat = (n: number) => Math.round(n * info.vatPercent) / 100;
  const monthly = plan.priceAed + vat(plan.priceAed);

  // what happens today
  let today: { kind: 'new' | 'upgrade' | 'downgrade'; amount: number } = { kind: 'new', amount: monthly };
  if (current?.currentPeriodStart && current.currentPeriodEnd) {
    if (plan.priceAed < current.plan.priceAed && !plan.exclusiveTopic) today = { kind: 'downgrade', amount: 0 };
    else {
      const start = new Date(current.currentPeriodStart).getTime();
      const end = new Date(current.currentPeriodEnd).getTime();
      const share = Math.min(1, Math.max(0, (end - Date.now()) / (end - start)));
      const net = Math.round((plan.priceAed - current.plan.priceAed) * share * 100) / 100;
      today = { kind: 'upgrade', amount: net < 1 ? 0 : net + vat(net) };
    }
  }
  const takenTopics = info.takenTopics.filter((t) => t !== current?.sponsorTopic);
  const needsTopic = plan.exclusiveTopic && !topic;
  const needsCard = today.amount > 0 && !card;

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const body = { plan: plan.slug, ...(plan.exclusiveTopic ? { sponsorTopic: topic } : {}) };
      const outcome = await completePayment(
        await api<PayOutcome>(current ? '/advertisers/me/plan/change' : '/advertisers/me/plan/subscribe', { method: 'POST', token, body }),
        token,
      );
      await onDone(
        outcome.result === 'scheduled'
          ? `Done. You'll move to ${plan.name} on ${longDate(current!.currentPeriodEnd)}; nothing to pay today.`
          : current
            ? `You're now on ${plan.name}.${today.amount > 0 ? ' The invoice for the difference is on its way by email.' : ''}`
            : `Your ${plan.name} plan is active. Your approved ads are running now, and the tax invoice is on its way by email.`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
      setBusy(false);
    }
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal pay-modal" role="dialog" aria-modal="true" aria-labelledby="pay-title">
        <h2 id="pay-title">{current ? `Switch to ${plan.name}` : `${plan.name} plan`}</h2>

        {plan.exclusiveTopic && (
          <label className="field">
            <span className="field-label">Topic to sponsor</span>
            <select className="input" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">Choose a topic…</option>
              {topics.map((t) => (
                <option key={t.slug} value={t.slug} disabled={takenTopics.includes(t.slug)}>
                  {t.name}
                  {takenTopics.includes(t.slug) ? ' (taken)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}

        <dl className="topup-sum">
          {today.kind === 'new' && (
            <>
              <div>
                <dt>{plan.name}, 1 month</dt>
                <dd>{aed(plan.priceAed)}</dd>
              </div>
              <div>
                <dt>VAT ({info.vatPercent}%)</dt>
                <dd>{aed(vat(plan.priceAed))}</dd>
              </div>
              <div className="topup-total">
                <dt>Pay today</dt>
                <dd>{aed(monthly)}</dd>
              </div>
            </>
          )}
          {today.kind === 'upgrade' && (
            <div className="topup-total">
              <dt>Pay today (rest of this month, incl. VAT)</dt>
              <dd>{aed(today.amount)}</dd>
            </div>
          )}
          {today.kind === 'downgrade' && (
            <div className="topup-total">
              <dt>Pay today</dt>
              <dd>{aed(0)}</dd>
            </div>
          )}
        </dl>
        <p className="field-hint">
          {today.kind === 'downgrade'
            ? `You keep ${current!.plan.name} until ${longDate(current!.currentPeriodEnd)}, then pay ${aed(monthly)} a month for ${plan.name}.`
            : today.kind === 'upgrade'
              ? `From ${longDate(current!.currentPeriodEnd)}: ${aed(monthly)} a month incl. VAT.`
              : `Then ${aed(monthly)} incl. VAT every month, charged automatically. Cancel anytime.`}
        </p>

        {today.amount > 0 &&
          (newCard ? (
            <AddCardForm
              token={token}
              submitLabel="Save card"
              onSaved={(c) => {
                setCard(c.cards.find((x) => x.isDefault)?.label ?? null);
                setNewCard(false);
              }}
              onCancel={card ? () => setNewCard(false) : undefined}
            />
          ) : (
            <div className="pay-card">
              <span>
                Pay with <strong>{card?.replace(/ \(\d\d\/\d\d\)$/, '')}</strong>
              </span>
              <button type="button" className="link-btn" onClick={() => setNewCard(true)} disabled={busy}>
                Use another card
              </button>
            </div>
          ))}

        {error && <Alert>{error}</Alert>}
        <div className="modal-actions">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={confirm} disabled={busy || needsTopic || needsCard || newCard && today.amount > 0}>
            {busy ? 'Processing…' : today.amount > 0 ? `Pay ${aed(today.amount)}` : today.kind === 'downgrade' ? `Switch on ${longDate(current!.currentPeriodEnd).replace(/ \d{4}$/, '')}` : 'Confirm'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
