import { BadGatewayException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Stripe from 'stripe';
import { PrismaService } from '../database/prisma.service';
import { AdvertiserProfile, Invoice } from '../models';
import { toFils } from './billing-rules';
import { BillingService } from './billing.service';
import { StripeService } from './stripe.service';

const SITE = process.env.SITE_NAME ?? 'LegalForum';

export type ChargeResult =
  | { status: 'succeeded'; paymentIntentId: string; paidWith: string | null }
  /** the bank wants the cardholder to confirm (3-D Secure) on the page */
  | { status: 'requires_action'; paymentIntentId: string; clientSecret: string }
  | { status: 'failed'; message: string };

const BRANDS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover', diners: 'Diners', jcb: 'JCB', unionpay: 'UnionPay' };

/** "Visa •••• 4242 (12/28)" */
export function cardLabel(card: { brand?: string | null; last4?: string | null; exp_month?: number | null; exp_year?: number | null } | null | undefined) {
  if (!card) return null;
  const brand = BRANDS[card.brand ?? ''] ?? (card.brand ? card.brand[0].toUpperCase() + card.brand.slice(1) : 'Card');
  const exp = card.exp_month && card.exp_year ? ` (${String(card.exp_month).padStart(2, '0')}/${String(card.exp_year).slice(-2)})` : '';
  return `${brand} •••• ${card.last4 ?? '????'}${exp}`;
}

/**
 * Saved cards and charging them, with the Stripe API only (no Stripe Checkout pages).
 * Card numbers never reach our server: the Ads Manager's card field is Stripe's own
 * (Stripe Elements) and sends the card to Stripe; we only keep the card's id (pm_…).
 */
@Injectable()
export class CardsService {
  private readonly logger = new Logger('Cards');

  constructor(
    private prisma: PrismaService,
    private stripe: StripeService,
    private billing: BillingService,
  ) {}

  /** Step 1 of adding a card: a SetupIntent the page confirms with the card field (+ 3-D Secure). */
  async setupIntent(adv: AdvertiserProfile) {
    const customer = await this.billing.syncCustomer(adv);
    const si = await this.stripe.client.setupIntents.create({
      customer,
      usage: 'off_session', // we charge it later for renewals
      allowed_payment_method_types: ['card'],
      metadata: { advertiserId: adv.id },
    });
    return { clientSecret: si.client_secret };
  }

  /** Step 2: the confirmed card becomes the default (if asked, or if it's the first card). */
  async saved(adv: AdvertiserProfile, paymentMethodId: string, makeDefault: boolean) {
    const pm = await this.own(adv, paymentMethodId);
    if (makeDefault || !adv.defaultPaymentMethodId) {
      await this.setDefault(adv, pm);
      return this.list({ ...adv, defaultPaymentMethodId: pm.id });
    }
    return this.list(adv);
  }

  async list(adv: AdvertiserProfile) {
    if (!adv.stripeCustomerId) return { cards: [], defaultId: null };
    const res = await this.stripe.client.paymentMethods.list({ customer: adv.stripeCustomerId, type: 'card', limit: 20 });
    return {
      defaultId: adv.defaultPaymentMethodId,
      cards: res.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand ?? 'card',
        last4: pm.card?.last4 ?? '',
        expMonth: pm.card?.exp_month ?? null,
        expYear: pm.card?.exp_year ?? null,
        label: cardLabel(pm.card),
        isDefault: pm.id === adv.defaultPaymentMethodId,
      })),
    };
  }

  async makeDefault(adv: AdvertiserProfile, paymentMethodId: string) {
    await this.setDefault(adv, await this.own(adv, paymentMethodId));
    return this.list({ ...adv, defaultPaymentMethodId: paymentMethodId });
  }

  /** Remove a card. The only card can't be removed while a plan is running. */
  async remove(adv: AdvertiserProfile, paymentMethodId: string) {
    await this.own(adv, paymentMethodId);
    const { cards } = await this.list(adv);
    const live = await this.prisma.advertiserSubscription.findFirst({ where: { advertiserId: adv.id, status: { in: ['active', 'past_due'] }, cancelAtPeriodEnd: false } });
    if (live && cards.length <= 1) throw new ConflictException('Add another card first: your plan renews with this card.');
    await this.stripe.client.paymentMethods.detach(paymentMethodId);
    if (adv.defaultPaymentMethodId === paymentMethodId) {
      const next = cards.find((c) => c.id !== paymentMethodId);
      await this.prisma.advertiserProfile.update({
        where: { id: adv.id },
        data: { defaultPaymentMethodId: next?.id ?? null, defaultCardLabel: next?.label ?? null },
      });
      return this.list({ ...adv, defaultPaymentMethodId: next?.id ?? null });
    }
    return this.list(adv);
  }

  /**
   * Charge an invoice's total to the default card.
   *   onSession  → the advertiser is on the page (can do 3-D Secure)
   *   offSession → renewals at night (no one there; the bank may decline asking for 3-D Secure)
   */
  async charge(adv: AdvertiserProfile, inv: Invoice, mode: 'on_session' | 'off_session'): Promise<ChargeResult> {
    if (!adv.defaultPaymentMethodId || !adv.stripeCustomerId) return { status: 'failed', message: 'No card on file. Add a card in Billing.' };
    try {
      const pi = await this.stripe.client.paymentIntents.create(
        {
          amount: toFils(Number(inv.total)),
          currency: 'aed',
          customer: adv.stripeCustomerId,
          payment_method: adv.defaultPaymentMethodId,
          allowed_payment_method_types: ['card'],
          confirm: true,
          off_session: mode === 'off_session',
          description: `${SITE} ${(inv.lines as unknown as { description: string }[])[0]?.description ?? 'invoice'}`,
          statement_descriptor_suffix: 'ADS',
          metadata: { invoiceId: inv.id, advertiserId: adv.id },
        },
        { idempotencyKey: `inv-${inv.id}-attempt-${inv.attempts + 1}` },
      );
      return this.result(pi);
    } catch (e) {
      const err = e as Stripe.errors.StripeError & { payment_intent?: Stripe.PaymentIntent };
      if (err.type === 'StripeCardError') {
        // off-session and the bank wants 3-D Secure: the advertiser must pay on the page
        if (err.code === 'authentication_required') return { status: 'failed', message: 'Your bank asked to confirm this payment. Please pay it in Billing.' };
        return { status: 'failed', message: err.message || 'Your card was declined.' };
      }
      this.logger.error(`Charge for invoice ${inv.id} failed: ${err.message}`);
      if (err.type === 'StripeConnectionError' || err.type === 'StripeAPIError') {
        throw new BadGatewayException('The payment service is not answering. Please try again in a minute.');
      }
      return { status: 'failed', message: 'The payment could not be made. Please try another card.' };
    }
  }

  /** After 3-D Secure on the page: load the payment again to see how it ended. */
  async retrieve(paymentIntentId: string): Promise<ChargeResult> {
    const pi = await this.stripe.client.paymentIntents.retrieve(paymentIntentId);
    return this.result(pi);
  }

  /** Refund a card payment in full (used with credit notes) */
  async refund(paymentIntentId: string, invoiceNumber: string | null) {
    const r = await this.stripe.client.refunds.create({ payment_intent: paymentIntentId, metadata: { invoice: invoiceNumber ?? '' } });
    return r.id;
  }

  /**
   * Clean-up after the earlier version, where plans were Stripe subscriptions.
   * Plans are now kept in our database and charged by our backend, so any subscription
   * still running in Stripe would charge the advertiser TWICE. This finds them
   * (cancel=false) or cancels them straight away (cancel=true, no refund, no proration).
   */
  async legacyStripeSubscriptions(cancel: boolean) {
    const advertisers = await this.prisma.advertiserProfile.findMany({
      where: { stripeCustomerId: { not: null } },
      select: { companyName: true, stripeCustomerId: true },
    });
    const found: { company: string; subscriptionId: string; status: string; amountAed: number | null; canceled: boolean; error?: string }[] = [];
    for (const a of advertisers) {
      const subs = await this.stripe.client.subscriptions.list({ customer: a.stripeCustomerId!, status: 'all', limit: 100 });
      for (const s of subs.data) {
        if (['canceled', 'incomplete_expired'].includes(s.status)) continue;
        const row = {
          company: a.companyName,
          subscriptionId: s.id,
          status: s.status,
          amountAed: s.items.data[0]?.price?.unit_amount != null ? s.items.data[0].price.unit_amount / 100 : null,
          canceled: false,
          error: undefined as string | undefined,
        };
        if (cancel) {
          try {
            await this.stripe.client.subscriptions.cancel(s.id, { invoice_now: false, prorate: false });
            row.canceled = true;
            this.logger.log(`Cancelled old Stripe subscription ${s.id} (${a.companyName})`);
          } catch (e) {
            row.error = (e as Error).message;
          }
        }
        found.push(row);
      }
    }
    return { checkedCustomers: advertisers.length, subscriptions: found };
  }

  // ---------- helpers ----------

  private async result(pi: Stripe.PaymentIntent): Promise<ChargeResult> {
    if (pi.status === 'succeeded') return { status: 'succeeded', paymentIntentId: pi.id, paidWith: await this.labelFor(pi) };
    if (pi.status === 'requires_action' && pi.client_secret) return { status: 'requires_action', paymentIntentId: pi.id, clientSecret: pi.client_secret };
    return { status: 'failed', message: pi.last_payment_error?.message ?? 'The payment was not completed.' };
  }

  private async labelFor(pi: Stripe.PaymentIntent) {
    const id = typeof pi.payment_method === 'string' ? pi.payment_method : pi.payment_method?.id;
    if (!id) return null;
    try {
      const pm = await this.stripe.client.paymentMethods.retrieve(id);
      return cardLabel(pm.card)?.replace(/ \(\d\d\/\d\d\)$/, '') ?? null;
    } catch {
      return null;
    }
  }

  /** The card must belong to this advertiser's Stripe customer */
  private async own(adv: AdvertiserProfile, paymentMethodId: string) {
    if (!/^pm_[A-Za-z0-9_]+$/.test(paymentMethodId) || !adv.stripeCustomerId) throw new NotFoundException('Card not found');
    let pm: Stripe.PaymentMethod;
    try {
      pm = await this.stripe.client.paymentMethods.retrieve(paymentMethodId);
    } catch {
      throw new NotFoundException('Card not found');
    }
    const owner = typeof pm.customer === 'string' ? pm.customer : pm.customer?.id;
    if (owner !== adv.stripeCustomerId) throw new NotFoundException('Card not found');
    return pm;
  }

  private async setDefault(adv: AdvertiserProfile, pm: Stripe.PaymentMethod) {
    await this.stripe.client.customers.update(adv.stripeCustomerId!, { invoice_settings: { default_payment_method: pm.id } });
    await this.prisma.advertiserProfile.update({ where: { id: adv.id }, data: { defaultPaymentMethodId: pm.id, defaultCardLabel: cardLabel(pm.card) } });
  }
}
