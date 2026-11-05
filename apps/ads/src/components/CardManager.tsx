'use client';

import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { getStripe } from '@/lib/stripe';
import { Cards } from '@/lib/types';
import { Alert, Button } from './ui';

/** Stripe's card field, styled like our inputs. Card details go straight to Stripe. */
const CARD_STYLE = {
  hidePostalCode: true,
  style: {
    base: {
      fontSize: '16px',
      color: '#141b2d',
      fontFamily: '"Public Sans Variable", system-ui, sans-serif',
      '::placeholder': { color: '#9aa2b1' },
      iconColor: '#14213d',
    },
    invalid: { color: '#b42318', iconColor: '#b42318' },
  },
};

/**
 * Add a card: Stripe's secure field on our page (Stripe Elements), confirmed with
 * a SetupIntent (the bank may show 3-D Secure), then saved as the default card.
 */
export function AddCardForm({
  token,
  makeDefault = true,
  submitLabel = 'Save card',
  onSaved,
  onCancel,
}: {
  token: string;
  makeDefault?: boolean;
  submitLabel?: string;
  onSaved: (cards: Cards) => void;
  onCancel?: () => void;
}) {
  const stripe = getStripe();
  if (!stripe) {
    return <Alert>Card payments are not set up yet (NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing). Please contact our team.</Alert>;
  }
  return (
    <Elements stripe={stripe}>
      <CardFields token={token} makeDefault={makeDefault} submitLabel={submitLabel} onSaved={onSaved} onCancel={onCancel} />
    </Elements>
  );
}

function CardFields({
  token,
  makeDefault,
  submitLabel,
  onSaved,
  onCancel,
}: {
  token: string;
  makeDefault: boolean;
  submitLabel: string;
  onSaved: (cards: Cards) => void;
  onCancel?: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [name, setName] = useState('');
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    const card = elements.getElement(CardElement);
    if (!card) return;
    setBusy(true);
    setError('');
    try {
      const { clientSecret } = await api<{ clientSecret: string }>('/advertisers/me/cards/setup', { method: 'POST', token });
      const { setupIntent, error: err } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: { card, billing_details: name.trim() ? { name: name.trim() } : undefined },
      });
      if (err || !setupIntent?.payment_method) throw new Error(err?.message ?? 'The card could not be saved.');
      const pm = typeof setupIntent.payment_method === 'string' ? setupIntent.payment_method : setupIntent.payment_method.id;
      onSaved(await api<Cards>('/advertisers/me/cards', { method: 'POST', token, body: { paymentMethodId: pm, makeDefault } }));
    } catch (e2) {
      setError(e2 instanceof ApiError || e2 instanceof Error ? e2.message : 'The card could not be saved.');
    }
    setBusy(false);
  }

  return (
    <form className="card-form" onSubmit={submit}>
      <label className="field">
        <span className="field-label">Name on card</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="cc-name" placeholder="As printed on the card" />
      </label>
      <div className="field">
        <span className="field-label">Card</span>
        <div className="card-box">
          <CardElement options={CARD_STYLE} onChange={(e) => (setComplete(e.complete), setError(e.error?.message ?? ''))} />
        </div>
        <span className="field-hint">🔒 Card details go straight to Stripe. We only keep the last 4 digits.</span>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="form-actions">
        <Button type="submit" disabled={!stripe || !complete || busy}>
          {busy ? 'Saving…' : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** Billing → Cards: list, add, make default, remove */
export function CardList({ token, cards, onChange }: { token: string; cards: Cards; onChange: (c: Cards) => void }) {
  const [adding, setAdding] = useState(cards.cards.length === 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function act(id: string, action: 'default' | 'remove') {
    if (action === 'remove' && !window.confirm('Remove this card?')) return;
    setBusy(id);
    setError('');
    try {
      onChange(
        await api<Cards>(action === 'default' ? `/advertisers/me/cards/${id}/default` : `/advertisers/me/cards/${id}`, {
          method: action === 'default' ? 'POST' : 'DELETE',
          token,
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
    setBusy(null);
  }

  return (
    <div className="cards">
      {cards.cards.length > 0 && (
        <ul className="card-list">
          {cards.cards.map((c) => (
            <li key={c.id} className={c.isDefault ? 'is-default' : ''}>
              <span className={`card-brand brand-${c.brand}`} aria-hidden>
                {c.brand === 'visa' ? 'VISA' : c.brand === 'mastercard' ? 'MC' : c.brand.slice(0, 4).toUpperCase()}
              </span>
              <span className="card-text">
                <strong>•••• {c.last4}</strong>
                <span>
                  Expires {String(c.expMonth).padStart(2, '0')}/{String(c.expYear).slice(-2)}
                </span>
              </span>
              {c.isDefault ? (
                <span className="pill pill-live">Used for payments</span>
              ) : (
                <span className="card-actions">
                  <button type="button" className="link-btn" disabled={!!busy} onClick={() => act(c.id, 'default')}>
                    Use this card
                  </button>
                  <button type="button" className="link-btn link-muted" disabled={!!busy} onClick={() => act(c.id, 'remove')}>
                    Remove
                  </button>
                </span>
              )}
              {c.isDefault && cards.cards.length > 1 && (
                <button type="button" className="link-btn link-muted" disabled={!!busy} onClick={() => act(c.id, 'remove')}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <Alert>{error}</Alert>}
      {adding ? (
        <AddCardForm
          token={token}
          makeDefault
          submitLabel={cards.cards.length ? 'Save and use this card' : 'Save card'}
          onSaved={(c) => {
            onChange(c);
            setAdding(false);
          }}
          onCancel={cards.cards.length ? () => setAdding(false) : undefined}
        />
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          + Add a card
        </Button>
      )}
    </div>
  );
}
