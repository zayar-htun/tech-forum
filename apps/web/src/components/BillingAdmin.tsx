'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Alert, Button } from './ui';

interface Sub {
  id: string;
  company: string;
  billingEmail: string;
  card: string | null;
  plan: string;
  planSlug: string;
  priceAed: number;
  status: 'active' | 'past_due' | 'canceled';
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pendingPlan: string | null;
  sponsorTopic: string | null;
  failedAttempts: number;
  nextRetryAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  liveAds: number;
  maxAds: number | null;
}

interface Inv {
  id: string;
  number: string | null;
  type: 'invoice' | 'credit_note';
  status: 'open' | 'paid' | 'void' | 'credited' | 'issued';
  company: string;
  description: string;
  issueDate: string;
  paidAt: string | null;
  paidWith: string | null;
  total: number;
  vatAmount: number;
  creditFor: string | null;
  attempts: number;
  lastError: string | null;
  refunded: boolean;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
const aed = (n: number) => `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }) : '—');

/**
 * /admin → Billing. Everything about monthly plans in one place:
 *   Subscriptions: cancel (now / at period end), free extra days, change plan, retry a failed payment
 *   Invoices: PDF, resend, void unpaid, credit note (+ card refund, + end the plan)
 */
export function BillingAdmin({ token }: { token: string }) {
  const [view, setView] = useState<'subs' | 'invoices'>('subs');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  async function runNow() {
    setRunning(true);
    setError('');
    try {
      const r = await api<Record<string, number | string>>('/admin/billing/run', { method: 'POST', token });
      setNotice(
        'skipped' in r
          ? `Not run: ${r.skipped}.`
          : `Renewals run: ${r.renewed ?? 0} renewed, ${r.failed ?? 0} failed, ${r.canceled ?? 0} ended after failed payments, ${r.ended ?? 0} cancelled plans ended.`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
    setRunning(false);
  }

  return (
    <div className="billing-admin">
      <div className="list-head">
        <div className="sort" role="group" aria-label="Billing">
          <button type="button" aria-pressed={view === 'subs'} onClick={() => setView('subs')}>
            Subscriptions
          </button>
          <button type="button" aria-pressed={view === 'invoices'} onClick={() => setView('invoices')}>
            Invoices &amp; credit notes
          </button>
        </div>
        <Button variant="secondary" size="sm" onClick={runNow} disabled={running} title="Renewals normally run every 15 minutes by themselves">
          {running ? 'Running…' : 'Run renewals now'}
        </Button>
      </div>
      {notice && <p className="notice">{notice}</p>}
      {error && <Alert>{error}</Alert>}
      {view === 'subs' ? <Subscriptions token={token} onNotice={setNotice} /> : <Invoices token={token} onNotice={setNotice} />}
      {view === 'subs' && <LegacyStripe token={token} />}
    </div>
  );
}

interface LegacyResult {
  checkedCustomers: number;
  subscriptions: { company: string; subscriptionId: string; status: string; amountAed: number | null; canceled: boolean; error?: string }[];
}

/**
 * Clean-up from the earlier version, when plans were Stripe subscriptions.
 * Plans now live in our database; anything still running in Stripe would charge twice.
 */
function LegacyStripe({ token }: { token: string }) {
  const [result, setResult] = useState<LegacyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function go(cancel: boolean) {
    if (cancel && !window.confirm(`Cancel ${result?.subscriptions.length ?? 0} subscription(s) in Stripe now? This cannot be undone.`)) return;
    setBusy(true);
    setError('');
    try {
      setResult(
        await api<LegacyResult>(cancel ? '/admin/billing/stripe-subscriptions/cancel' : '/admin/billing/stripe-subscriptions', {
          method: cancel ? 'POST' : 'GET',
          token,
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not reach Stripe');
    }
    setBusy(false);
  }

  const open = result?.subscriptions.filter((s) => !s.canceled) ?? [];
  return (
    <section className="panel legacy-stripe">
      <h3>Old Stripe subscriptions</h3>
      <p className="muted">
        Plans are now renewed by our own backend, so nothing should be running as a subscription in Stripe. Anything found here
        is left over from the earlier version and would charge the advertiser twice.
      </p>
      {error && <Alert>{error}</Alert>}
      {result && (
        <p className="legacy-result">
          Checked {result.checkedCustomers} Stripe customers:{' '}
          {result.subscriptions.length === 0 ? (
            <strong>nothing running in Stripe. All good.</strong>
          ) : (
            <strong>
              {result.subscriptions.length} found, {result.subscriptions.filter((s) => s.canceled).length} cancelled.
            </strong>
          )}
        </p>
      )}
      {result && result.subscriptions.length > 0 && (
        <ul className="legacy-list">
          {result.subscriptions.map((s) => (
            <li key={s.subscriptionId}>
              <span>
                {s.company} · <code>{s.subscriptionId}</code> · {s.status}
                {s.amountAed != null && ` · AED ${s.amountAed.toFixed(2)}/mo`}
              </span>
              <span className={`pill pill-${s.canceled ? 'live' : s.error ? 'bad' : 'pending'}`}>{s.canceled ? 'Cancelled' : s.error ? s.error : 'Still running'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="inline-form">
        <Button size="sm" variant="secondary" onClick={() => go(false)} disabled={busy}>
          {busy ? 'Checking…' : 'Check Stripe'}
        </Button>
        {open.length > 0 && (
          <Button size="sm" onClick={() => go(true)} disabled={busy}>
            Cancel {open.length} in Stripe
          </Button>
        )}
      </div>
    </section>
  );
}

// ---------------- subscriptions ----------------

function Subscriptions({ token, onNotice }: { token: string; onNotice: (s: string) => void }) {
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState<Sub[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<Sub[]>(`/admin/billing/subscriptions${status ? `?status=${status}` : ''}`, { token })
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [status, token]);
  useEffect(load, [load]);

  async function act(path: string, body: unknown, done: string) {
    setError('');
    try {
      await api(path, { method: 'POST', token, body });
      onNotice(done);
      setOpen(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }

  return (
    <>
      <div className="admin-filters">
        <label>
          Show{' '}
          <select className="input input-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="past_due">Payment failed</option>
            <option value="canceled">Ended</option>
          </select>
        </label>
        {rows && <span className="muted">{rows.length} subscriptions</span>}
      </div>
      {error && <Alert>{error}</Alert>}
      {!rows ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No subscriptions.</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Advertiser</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Paid until</th>
                <th>Card</th>
                <th className="num">Live ads</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <Fragment key={s.id}>
                  <tr className={open === s.id ? 'is-open' : ''}>
                    <td>
                      <strong>{s.company}</strong>
                      <span className="sub-line">{s.billingEmail}</span>
                    </td>
                    <td>
                      {s.plan} <span className="sub-line">{aed(s.priceAed)}/mo{s.sponsorTopic ? ` · sponsors ${s.sponsorTopic}` : ''}</span>
                      {s.pendingPlan && <span className="sub-line">→ {s.pendingPlan} at renewal</span>}
                    </td>
                    <td>
                      <SubStatus s={s} />
                    </td>
                    <td>{day(s.currentPeriodEnd)}</td>
                    <td className="sub-line-cell">{s.card ?? <span className="muted">No card</span>}</td>
                    <td className="num">
                      {s.liveAds}
                      {s.maxAds != null && ` / ${s.maxAds}`}
                    </td>
                    <td>
                      {s.status !== 'canceled' && (
                        <Button size="sm" variant="secondary" onClick={() => setOpen(open === s.id ? null : s.id)}>
                          {open === s.id ? 'Close' : 'Manage'}
                        </Button>
                      )}
                    </td>
                  </tr>
                  {open === s.id && (
                    <tr className="manage-row">
                      <td colSpan={7}>
                        <ManageSub s={s} onAct={act} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SubStatus({ s }: { s: Sub }) {
  if (s.status === 'canceled') {
    return (
      <>
        <span className="pill pill-neutral">Ended {day(s.canceledAt)}</span>
        {s.cancelReason && <span className="sub-line">{s.cancelReason}</span>}
      </>
    );
  }
  if (s.status === 'past_due') {
    return (
      <>
        <span className="pill pill-bad">Payment failed ×{s.failedAttempts}</span>
        <span className="sub-line">Next try {day(s.nextRetryAt)}</span>
      </>
    );
  }
  if (s.cancelAtPeriodEnd) {
    return (
      <>
        <span className="pill pill-pending">Ends {day(s.currentPeriodEnd)}</span>
        {s.cancelReason && <span className="sub-line">{s.cancelReason}</span>}
      </>
    );
  }
  return <span className="pill pill-live">Active</span>;
}

const PLANS = [
  { slug: 'starter', name: 'Starter' },
  { slug: 'growth', name: 'Growth' },
  { slug: 'pro', name: 'Pro' },
  { slug: 'topic_sponsor', name: 'Topic Sponsor' },
];

function ManageSub({ s, onAct }: { s: Sub; onAct: (path: string, body: unknown, done: string) => Promise<void> }) {
  const [days, setDays] = useState('7');
  const [plan, setPlan] = useState(s.planSlug);
  const [topic, setTopic] = useState(s.sponsorTopic ?? '');
  const [when, setWhen] = useState<'period_end' | 'now'>('period_end');
  const [reason, setReason] = useState('');
  const base = `/admin/billing/subscriptions/${s.id}`;

  return (
    <div className="manage-grid">
      {s.status === 'past_due' && (
        <section>
          <h4>Failed payment</h4>
          <p className="muted">Charge the saved card again now.</p>
          <Button size="sm" onClick={() => onAct(`${base}/retry`, undefined, `${s.company}: payment retried.`)}>
            Retry payment
          </Button>
        </section>
      )}
      {s.status === 'active' && (
        <section>
          <h4>Free days</h4>
          <p className="muted">Moves the renewal date (e.g. after an outage).</p>
          <div className="inline-form">
            <input className="input input-sm num" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} aria-label="Days" />
            <span>days</span>
            <Button size="sm" disabled={!Number(days)} onClick={() => onAct(`${base}/extend`, { days: Number(days) }, `${s.company}: ${days} free days added.`)}>
              Add
            </Button>
          </div>
        </section>
      )}
      <section>
        <h4>Change plan</h4>
        <p className="muted">Takes effect now. No charge.</p>
        <div className="inline-form">
          <select className="input input-sm" value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">
            {PLANS.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
          {plan === 'topic_sponsor' && (
            <input className="input input-sm" placeholder="topic slug, e.g. property" value={topic} onChange={(e) => setTopic(e.target.value.trim())} aria-label="Topic" />
          )}
          <Button
            size="sm"
            disabled={plan === s.planSlug && topic === (s.sponsorTopic ?? '')}
            onClick={() => onAct(`${base}/plan`, { plan, ...(plan === 'topic_sponsor' ? { sponsorTopic: topic } : {}) }, `${s.company}: plan changed.`)}
          >
            Change
          </Button>
        </div>
      </section>
      <section>
        <h4>{s.cancelAtPeriodEnd ? 'Ending' : 'Cancel'}</h4>
        {s.cancelAtPeriodEnd ? (
          <>
            <p className="muted">Set to end on {day(s.currentPeriodEnd)}.</p>
            <Button size="sm" variant="secondary" onClick={() => onAct(`${base}/resume`, undefined, `${s.company}: plan will keep renewing.`)}>
              Keep renewing
            </Button>
          </>
        ) : (
          <div className="stack-form">
            <label className="radio">
              <input type="radio" checked={when === 'period_end'} onChange={() => setWhen('period_end')} /> At the end of the paid month
            </label>
            <label className="radio">
              <input type="radio" checked={when === 'now'} onChange={() => setWhen('now')} /> Now (ads stop at once, no refund)
            </label>
            <input className="input input-sm" placeholder="Reason (kept in the record)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            <Button
              size="sm"
              variant="secondary"
              disabled={reason.trim().length < 3}
              onClick={() => onAct(`${base}/cancel`, { when, reason: reason.trim() }, `${s.company}: plan ${when === 'now' ? 'ended' : 'set to end'}.`)}
            >
              Cancel plan
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

// ---------------- invoices ----------------

function Invoices({ token, onNotice }: { token: string; onNotice: (s: string) => void }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Inv[] | null>(null);
  const [crediting, setCrediting] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (status) p.set('status', status === 'credit_note' ? '' : status);
    if (status === 'credit_note') p.set('type', 'credit_note');
    if (q.trim()) p.set('q', q.trim());
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    api<Inv[]>(`/admin/billing/invoices${p.size ? `?${p}` : ''}`, { token })
      .then(setRows)
      .catch((e) => setError((e as Error).message));
  }, [status, q, token]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function post(path: string, body: unknown, done: string) {
    setError('');
    try {
      const r = await api<{ number?: string }>(path, { method: 'POST', token, body });
      onNotice(r.number ? `${done} ${r.number} issued and emailed.` : done);
      setCrediting(null);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }

  async function pdf(i: Inv) {
    const res = await fetch(`${API_URL}/admin/billing/invoices/${i.id}/pdf`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return setError('Could not open the PDF');
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  }

  return (
    <>
      <div className="admin-filters">
        <label>
          Show{' '}
          <select className="input input-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="paid">Paid</option>
            <option value="open">Unpaid</option>
            <option value="credited">Credited</option>
            <option value="void">Void</option>
            <option value="credit_note">Credit notes</option>
          </select>
        </label>
        <input className="input input-sm" placeholder="Search number or company" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      </div>
      {error && <Alert>{error}</Alert>}
      {!rows ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No invoices.</p>
      ) : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Advertiser</th>
                <th>Date</th>
                <th>Description</th>
                <th className="num">Total</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <Fragment key={i.id}>
                  <tr>
                    <td>
                      <strong>{i.number ?? '—'}</strong>
                    </td>
                    <td>{i.company}</td>
                    <td>{day(i.paidAt ?? i.issueDate)}</td>
                    <td className="desc-cell">
                      {i.type === 'credit_note' ? `Credit note for ${i.creditFor}` : i.description}
                      {i.paidWith && <span className="sub-line">{i.paidWith}</span>}
                      {i.status === 'open' && i.lastError && <span className="sub-line error-line">{i.lastError}</span>}
                    </td>
                    <td className="num">{i.type === 'credit_note' ? `−${aed(i.total)}` : aed(i.total)}</td>
                    <td>
                      <InvStatus i={i} />
                    </td>
                    <td className="row-actions">
                      {i.number && (
                        <>
                          <button type="button" className="link-btn" onClick={() => pdf(i)}>
                            PDF
                          </button>
                          <button type="button" className="link-btn" onClick={() => post(`/admin/billing/invoices/${i.id}/resend`, undefined, `${i.number} emailed again.`)}>
                            Resend
                          </button>
                        </>
                      )}
                      {i.status === 'open' && (
                        <button type="button" className="link-btn" onClick={() => post(`/admin/billing/invoices/${i.id}/void`, undefined, 'Invoice voided.')}>
                          Void
                        </button>
                      )}
                      {i.status === 'paid' && i.type === 'invoice' && (
                        <button type="button" className="link-btn" onClick={() => setCrediting(crediting === i.id ? null : i.id)}>
                          Credit note…
                        </button>
                      )}
                    </td>
                  </tr>
                  {crediting === i.id && (
                    <tr className="manage-row">
                      <td colSpan={7}>
                        <CreditForm inv={i} onSubmit={(body) => post(`/admin/billing/invoices/${i.id}/credit-note`, body, 'Credit note')} onCancel={() => setCrediting(null)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function InvStatus({ i }: { i: Inv }) {
  const map: Record<string, [string, string]> = {
    paid: ['Paid', 'live'],
    open: [i.attempts > 0 ? `Unpaid (${i.attempts} tries)` : 'Unpaid', 'bad'],
    void: ['Void', 'neutral'],
    credited: ['Credited', 'neutral'],
    issued: [i.refunded ? 'Refunded' : 'Issued', 'pending'],
  };
  const [label, tone] = map[i.status] ?? [i.status, 'neutral'];
  return <span className={`pill pill-${tone}`}>{label}</span>;
}

function CreditForm({ inv, onSubmit, onCancel }: { inv: Inv; onSubmit: (b: { reason: string; refund: boolean; cancelPlan: boolean }) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState(!!inv.paidWith);
  const [cancelPlan, setCancelPlan] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="credit-form">
      <h4>Credit note for {inv.number}</h4>
      <p className="muted">Cancels the full invoice ({aed(inv.total)} incl. VAT) with a numbered tax credit note, emailed to the advertiser.</p>
      <input className="input input-sm" placeholder="Reason, printed on the credit note" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      <label className="check">
        <input type="checkbox" checked={refund} disabled={!inv.paidWith} onChange={(e) => setRefund(e.target.checked)} /> Refund {aed(inv.total)} to {inv.paidWith ?? 'the card'}
      </label>
      <label className="check">
        <input type="checkbox" checked={cancelPlan} onChange={(e) => setCancelPlan(e.target.checked)} /> Also end the plan now (ads stop)
      </label>
      <div className="inline-form">
        <Button
          size="sm"
          disabled={reason.trim().length < 3 || busy}
          onClick={async () => {
            setBusy(true);
            await onSubmit({ reason: reason.trim(), refund, cancelPlan });
            setBusy(false);
          }}
        >
          {busy ? 'Issuing…' : 'Issue credit note'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}