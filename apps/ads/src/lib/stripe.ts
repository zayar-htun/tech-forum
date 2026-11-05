'use client';

import { loadStripe, Stripe } from '@stripe/stripe-js';
import { api, ApiError } from './api';

const KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';
let promise: Promise<Stripe | null> | null = null;

/** Stripe.js (loaded once). null when NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY isn't set. */
export function getStripe() {
  if (!KEY) return null;
  promise ??= loadStripe(KEY);
  return promise;
}

/** What the API answers when asked to pay */
export type PayOutcome =
  | { result: 'paid' }
  | { result: 'requires_action'; clientSecret: string; invoiceId: string }
  | { result: 'scheduled' }
  | { result: 'switched' };

/**
 * Finish a payment: if the bank wants 3-D Secure, Stripe shows its pop-up on this page,
 * then the API checks the payment and activates the plan.
 */
export async function completePayment(outcome: PayOutcome, token: string): Promise<PayOutcome> {
  if (outcome.result !== 'requires_action') return outcome;
  const stripe = await getStripe();
  if (!stripe) throw new ApiError(0, 'Card payments are not set up yet.');
  const { error } = await stripe.confirmCardPayment(outcome.clientSecret);
  if (error) {
    // tell the API, so it can close the attempt
    await api('/advertisers/me/plan/confirm-payment', { method: 'POST', token, body: { invoiceId: outcome.invoiceId } }).catch(() => undefined);
    throw new ApiError(402, error.message ?? 'The payment was not confirmed.');
  }
  return api<PayOutcome>('/advertisers/me/plan/confirm-payment', { method: 'POST', token, body: { invoiceId: outcome.invoiceId } });
}

/** Download an invoice PDF (the API needs the login token, so a plain link won't do). */
export async function downloadPdf(path: string, token: string, fileName: string) {
  const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';
  const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new ApiError(res.status, 'Could not download the invoice');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
