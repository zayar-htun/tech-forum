'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { PlanBilling } from '@/components/PlanBilling';
import { Alert, Badge, Button, ButtonLink, EmptyState } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { aed, shortDate } from '@/lib/format';
import { Billing, Payment } from '@/lib/types';

type Load = { kind: 'loading' } | { kind: 'error'; status: number; message: string } | { kind: 'ready'; billing: Billing };
type Banner = { tone: 'ok' | 'info' | 'error'; text: string } | null;

/**
 * Billing: add funds with Stripe, see the balance and download invoices.
 * Stripe sends people back here with ?session_id=… (paid) or ?cancelled=1.
 */
export default function BillingPage() {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [banner, setBanner] = useState<Banner>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setLoad({ kind: 'ready', billing: await api<Billing>('/advertisers/me/billing', { token }) });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, 'Could not load billing');
      setLoad({ kind: 'error', status: err.status, message: err.message });
    }
  }, [token]);

  useEffect(() => {
    if (!ready) return;
    if (!token) return router.replace('/login');

    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    const cancelled = params.get('cancelled');
    if (sessionId || cancelled) router.replace('/billing'); // clean the address bar

    if (cancelled) {
      setBanner({ tone: 'info', text: 'Payment cancelled. You were not charged.' });
      refresh();
    } else if (sessionId) {
      setBanner({ tone: 'info', text: 'Confirming your payment…' });
      confirm(sessionId);
    } else {
      refresh();
    }

    // Back from Stripe: ask the API to check the payment (it credits the balance once).
    async function confirm(id: string, attempt = 1): Promise<void> {
      try {
        const billing = await api<Billing>('/advertisers/me/topups/confirm', { method: 'POST', token, body: { sessionId: id } });
        setLoad({ kind: 'ready', billing });
        const paid = billing.payments.find((p) => p.status === 'paid');
        if (paid && Date.now() - new Date(paid.paidAt ?? 0).getTime() < 30 * 60_000) {
          setBanner({ tone: 'ok', text: `Payment received. ${aed(paid.amount)} was added to your balance. Your tax invoice is on its way by email.` });
        } else if (attempt < 4) {
          setTimeout(() => confirm(id, attempt + 1), 2000); // e.g. the bank is still confirming
        } else {
          setBanner({ tone: 'info', text: 'Your payment is still being confirmed. Your balance will update automatically.' });
        }
      } catch (e) {
        setBanner({ tone: 'error', text: e instanceof ApiError ? e.message : 'Could not confirm the payment.' });
        refresh();
      }
    }
  }, [ready, token, router, refresh]);

  if (load.kind === 'loading') return <p className="muted">Loading…</p>;

  if (load.kind === 'error') {
    return (
      <EmptyState title={load.status === 403 ? 'Billing opens after approval' : 'Billing is not available'}>
        <p className="muted">
          {load.status === 403
            ? 'You can add funds once our team has approved your advertiser account.'
            : load.message}
        </p>
        <ButtonLink href="/" variant="secondary">
          Back to Ads Manager
        </ButtonLink>
      </EmptyState>
    );
  }

  const b = load.billing;
  return (
    <>
      <div className="page-head">
        <Link href="/" className="back-link">
          ← Ads Manager
        </Link>
        <h1>Billing</h1>
        <p>
          {b.mode === 'plans'
            ? 'Your monthly plan and every invoice. A tax invoice is emailed for every payment.'
            : 'Your ads are paid from a prepaid balance. Add funds by card. A tax invoice is emailed for every payment.'}
        </p>
      </div>

      {banner && (
        <div className={`billing-banner banner-${banner.tone}`} role="status">
          {banner.text}
        </div>
      )}

      {b.mode === 'plans' ? (
        <PlanBilling token={token!} billingEmail={b.billingEmail} />
      ) : (
      <>
      <div className="billing-grid">
        <TopUp billing={b} token={token!} />
        <div className="panel balance-panel">
          <span className="stat-label">Current balance</span>
          <strong className="balance-value">{aed(b.balance)}</strong>
          <p className="field-hint">
            Invoices go to <strong>{b.billingEmail}</strong>. To change it, contact our team.
          </p>
        </div>
      </div>

      <section className="panel billing-history">
        <h3>Payment history</h3>
        {b.payments.length === 0 ? (
          <p className="muted">No payments yet. Your first top-up will show here with its invoice.</p>
        ) : (
          <PaymentTable payments={b.payments} />
        )}
      </section>
      </>
      )}
    </>
  );
}

function TopUp({ billing, token }: { billing: Billing; token: string }) {
  const [amount, setAmount] = useState<number>(billing.presets[1] ?? billing.minTopUp);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const value = custom ? Number(custom) : amount;
  const valid = Number.isInteger(value) && value >= billing.minTopUp && value <= billing.maxTopUp;
  const vat = valid ? Math.round(value * billing.vatPercent) / 100 : 0;

  async function pay() {
    setBusy(true);
    setError('');
    try {
      const r = await api<{ url: string }>('/advertisers/me/topups', { method: 'POST', token, body: { amount: value } });
      window.location.href = r.url; // Stripe's secure payment page
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not open the payment page');
      setBusy(false);
    }
  }

  return (
    <div className="panel topup">
      <h3>Add funds</h3>
      {!billing.paymentsEnabled && <Alert>Online payments are not set up yet. Please contact our team to top up.</Alert>}

      <div className="amount-picks" role="radiogroup" aria-label="Amount">
        {billing.presets.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={!custom && amount === p}
            className={`amount-pick ${!custom && amount === p ? 'is-on' : ''}`}
            onClick={() => {
              setAmount(p);
              setCustom('');
            }}
          >
            AED {p.toLocaleString('en-US')}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="field-label">Or enter an amount</span>
        <span className="money-input">
          <span>AED</span>
          <input
            className="input"
            inputMode="numeric"
            placeholder={`${billing.minTopUp} – ${billing.maxTopUp.toLocaleString('en-US')}`}
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
          />
        </span>
        {custom && !valid && (
          <span className="field-hint field-error">
            Enter between AED {billing.minTopUp} and AED {billing.maxTopUp.toLocaleString('en-US')}.
          </span>
        )}
      </label>

      <dl className="topup-sum">
        <div>
          <dt>Ad credit</dt>
          <dd>{valid ? aed(value) : '—'}</dd>
        </div>
        {billing.vatPercent > 0 && (
          <div>
            <dt>VAT ({billing.vatPercent}%)</dt>
            <dd>{valid ? aed(vat) : '—'}</dd>
          </div>
        )}
        <div className="topup-total">
          <dt>Total to pay</dt>
          <dd>{valid ? aed(value + vat) : '—'}</dd>
        </div>
      </dl>

      {error && <Alert>{error}</Alert>}
      <Button block disabled={!valid || busy || !billing.paymentsEnabled} onClick={pay}>
        {busy ? 'Opening secure payment…' : valid ? `Pay ${aed(value + vat)}` : 'Pay'}
      </Button>
      <p className="field-hint secure-note">🔒 You&apos;ll pay on Stripe&apos;s secure page. We never see your card details.</p>
    </div>
  );
}

const STATUS: Record<Payment['status'], { label: string; tone: 'verified' | 'pending' | 'neutral' }> = {
  paid: { label: 'Paid', tone: 'verified' },
  pending: { label: 'Not completed', tone: 'pending' },
  failed: { label: 'Failed', tone: 'neutral' },
  expired: { label: 'Cancelled', tone: 'neutral' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

function PaymentTable({ payments }: { payments: Payment[] }) {
  return (
    <div className="table-wrap">
      <table className="pay-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Invoice</th>
            <th>Item</th>
            <th className="num">Amount</th>
            <th className="num">VAT</th>
            <th className="num">Total paid</th>
            <th>Status</th>
            <th aria-label="Download" />
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <td data-label="Date">{shortDate(p.paidAt ?? p.createdAt)}</td>
              <td data-label="Invoice">{p.invoiceNumber ?? '—'}</td>
              <td data-label="Item">{p.planName ? `${p.planName} plan` : 'Ad credit'}</td>
              <td data-label="Amount" className="num">{aed(p.amount)}</td>
              <td data-label="VAT" className="num">{aed(p.vatAmount)}</td>
              <td data-label="Total paid" className="num strong">{aed(p.total)}</td>
              <td data-label="Status">
                <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
              </td>
              <td className="pay-links">
                {p.invoiceUrl && (
                  <a href={p.invoiceUrl} target="_blank" rel="noreferrer">
                    View
                  </a>
                )}
                {p.invoicePdfUrl && (
                  <a href={p.invoicePdfUrl} target="_blank" rel="noreferrer">
                    PDF
                  </a>
                )}
                {p.status === 'paid' && !p.invoiceUrl && <span className="muted">Preparing…</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
