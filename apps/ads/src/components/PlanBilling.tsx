'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { aed } from '@/lib/format';
import { downloadPdf } from '@/lib/stripe';
import { Cards, MyPlan, OwnInvoice } from '@/lib/types';
import { CardList } from './CardManager';
import { Alert, ButtonLink } from './ui';

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }) : '—';

const STATUS: Record<string, { label: string; tone: string }> = {
  paid: { label: 'Paid', tone: 'live' },
  credited: { label: 'Credited', tone: 'neutral' },
  issued: { label: 'Credit note', tone: 'neutral' },
  open: { label: 'Unpaid', tone: 'bad' },
  void: { label: 'Not paid', tone: 'neutral' },
};

/** Billing page with monthly plans: the plan, cards (#cards) and every invoice / credit note. */
export function PlanBilling({ token, billingEmail }: { token: string; billingEmail: string }) {
  const [mine, setMine] = useState<MyPlan | null>(null);
  const [cards, setCards] = useState<Cards | null>(null);
  const [invoices, setInvoices] = useState<OwnInvoice[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api<MyPlan>('/advertisers/me/plan', { token }),
      api<Cards>('/advertisers/me/cards', { token }),
      api<OwnInvoice[]>('/advertisers/me/invoices', { token }),
    ])
      .then(([m, c, i]) => {
        setMine(m);
        setCards(c);
        setInvoices(i);
        if (window.location.hash === '#cards') setTimeout(() => document.getElementById('cards')?.scrollIntoView({ behavior: 'smooth' }), 100);
      })
      .catch((e) => setError((e as Error).message));
  }, [token]);

  if (error) return <Alert>{error}</Alert>;
  if (!mine || !cards || !invoices) return <p className="muted">Loading…</p>;

  const sub = mine.subscription;
  const live = sub && sub.status !== 'canceled' ? sub : null;

  async function pdf(i: OwnInvoice) {
    try {
      await downloadPdf(`/advertisers/me/invoices/${i.id}/pdf`, token, `${i.number ?? 'invoice'}.pdf`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <div className="billing-grid">
        <div className={`panel plan-summary ${live?.status === 'past_due' ? 'is-bad' : ''}`}>
          <div>
            <span className="stat-label">Your plan</span>
            <strong className="balance-value">{live ? live.plan.name : 'No plan'}</strong>
            <p className="field-hint">
              {!live
                ? 'Choose a plan to run your ads.'
                : live.status === 'past_due'
                  ? `Renewal of ${aed(live.amountDue ?? 0)} failed: ads paused. Change the card below, then pay on the Plans page.`
                  : `${aed(live.plan.priceAed)} a month + VAT · ${live.cancelAtPeriodEnd ? 'ends' : live.pendingPlan ? `changes to ${live.pendingPlan.name}` : 'renews'} on ${day(live.currentPeriodEnd)}`}
            </p>
          </div>
          <ButtonLink href="/plans" variant={live ? 'secondary' : 'primary'} size="sm">
            {live?.status === 'past_due' ? 'Pay now' : live ? 'Change plan' : 'Choose a plan'}
          </ButtonLink>
        </div>

        <div className="panel" id="cards">
          <h3>Cards</h3>
          <CardList token={token} cards={cards} onChange={setCards} />
        </div>
      </div>

      <section className="panel billing-history">
        <h3>Invoices</h3>
        <p className="field-hint invoices-note">
          Tax invoices are emailed to <strong>{billingEmail}</strong> after every payment. To change the address or your company
          details, contact our team.
        </p>
        {invoices.length === 0 ? (
          <p className="muted">No invoices yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="pay-table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Description</th>
                  <th className="num">VAT</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th aria-label="Download" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const st = i.failed ? { label: 'Payment failed', tone: 'bad' } : (STATUS[i.status] ?? STATUS.open);
                  return (
                    <tr key={i.id}>
                      <td data-label="Number">{i.number ?? '—'}</td>
                      <td data-label="Date">{day(i.paidAt ?? i.issueDate)}</td>
                      <td data-label="Description" className="inv-desc">
                        {i.type === 'credit_note' ? `Credit note for ${i.creditFor}` : i.description}
                        {i.lastError && <span className="inv-error">{i.lastError}</span>}
                      </td>
                      <td data-label="VAT" className="num">{aed(i.vatAmount)}</td>
                      <td data-label="Total" className="num strong">{i.type === 'credit_note' ? `−${aed(i.total)}` : aed(i.total)}</td>
                      <td data-label="Status">
                        <span className={`pill pill-${st.tone}`}>{st.label}</span>
                      </td>
                      <td className="pay-links">
                        {i.number && (
                          <button type="button" className="link-btn" onClick={() => pdf(i)}>
                            PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="field-hint">
          Questions about an invoice? <Link href="mailto:billing@yourdomain.com">Contact billing</Link>.
        </p>
      </section>
    </>
  );
}
