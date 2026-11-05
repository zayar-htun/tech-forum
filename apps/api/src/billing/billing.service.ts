import { BadGatewayException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Stripe from 'stripe';
import { PrismaService } from '../database/prisma.service';
import { AdvertiserProfile, Payment } from '../models';
import { NotificationsService } from '../notifications/notifications.service';
import {
  aed,
  fromFils,
  MAX_TOP_UP,
  MIN_TOP_UP,
  toFils,
  TOP_UP_PRESETS,
  VAT_PERCENT,
  vatFor,
} from './billing-rules';
import { billingMode } from './plans.service';
import { StripeService } from './stripe.service';

const ADS = (process.env.ADS_ORIGIN ?? 'http://localhost:3001').replace(/\/$/, '');
const SITE = process.env.SITE_NAME ?? 'LegalForum';

/**
 * Prepaid wallet for advertisers.
 *
 *  1. topUp()      → saves a "pending" Payment and opens Stripe Checkout
 *  2. the advertiser pays on Stripe's page
 *  3. Stripe calls our webhook → fulfil() marks it "paid" and adds the money to the balance
 *     (confirm() does the same check when they come back, in case the webhook is slow)
 *  4. Stripe creates the VAT invoice and emails it; we save its links for the billing page
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(
    private prisma: PrismaService,
    private stripe: StripeService,
    private notifications: NotificationsService,
  ) {}

  /** Billing page: balance, top-up rules and payment history */
  async summary(userId: string) {
    const adv = await this.approvedAdvertiser(userId);
    const payments = await this.prisma.payment.findMany({
      where: {
        advertiserId: adv.id,
        // checkouts that were opened but never paid are not shown
        status: { in: ['paid', 'refunded', 'failed'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      mode: billingMode(),
      balance: Number(adv.balance),
      currency: 'AED',
      vatPercent: VAT_PERCENT,
      minTopUp: MIN_TOP_UP,
      maxTopUp: MAX_TOP_UP,
      presets: TOP_UP_PRESETS,
      paymentsEnabled: this.stripe.enabled,
      billingEmail: adv.billingEmail,
      payments: payments.map((p) => this.view(p)),
    };
  }

  /** Start a top-up: returns the Stripe Checkout URL to send the browser to. */
  async topUp(userId: string, amount: number) {
    if (billingMode() !== 'wallet') throw new ForbiddenException('Top-ups are turned off. Choose a monthly plan instead.');
    const adv = await this.approvedAdvertiser(userId);
    const stripe = this.stripe.client; // throws 503 if Stripe isn't configured
    const vat = vatFor(amount);

    const payment = await this.prisma.payment.create({
      data: { advertiserId: adv.id, amount, vatAmount: vat, total: amount + vat, status: 'pending' },
    });

    try {
      const customer = await this.syncCustomer(adv);
      const taxRate = await this.stripe.vatTaxRateId();
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          customer,
          client_reference_id: payment.id,
          currency: 'aed',
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: 'aed',
                unit_amount: toFils(amount),
                product_data: {
                  name: `${SITE} advertising credit`,
                  description: `Prepaid balance for ads on ${SITE}`,
                },
              },
              ...(taxRate ? { tax_rates: [taxRate] } : {}),
            },
          ],
          // Stripe turns the payment into a proper invoice (with number, VAT and the customer's TRN)
          // and emails it, as long as "Successful payments" emails are on in the Stripe Dashboard.
          invoice_creation: {
            enabled: true,
            invoice_data: {
              description: `Top-up of ${aed(amount)} prepaid advertising credit`,
              metadata: { paymentId: payment.id, advertiserId: adv.id },
              custom_fields: [{ name: 'Trade licence', value: adv.tradeLicenseNumber.slice(0, 140) }],
              footer: `Thank you for advertising on ${SITE}. Credit is added to your Ads Manager balance.`,
            },
          },
          payment_intent_data: {
            description: `${SITE} ad credit top-up`,
            metadata: { paymentId: payment.id, advertiserId: adv.id },
          },
          metadata: { paymentId: payment.id, advertiserId: adv.id },
          success_url: `${ADS}/billing?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${ADS}/billing?cancelled=1`,
        },
        { idempotencyKey: `topup-${payment.id}` },
      );
      await this.prisma.payment.update({ where: { id: payment.id }, data: { stripeCheckoutSessionId: session.id } });
      return { url: session.url };
    } catch (e) {
      await this.prisma.payment.delete({ where: { id: payment.id } }).catch(() => undefined);
      if (e instanceof HttpException) throw e;
      this.logger.error(`Could not start Stripe checkout for ${adv.companyName}: ${(e as Error).message}`);
      throw new BadGatewayException('Could not open the payment page. Please try again in a minute.');
    }
  }

  /**
   * Called when the advertiser comes back from Stripe with ?session_id=…
   * Credits the balance right away if paid (the webhook may arrive a few seconds later;
   * fulfil() makes sure the money is only added once).
   */
  async confirm(userId: string, sessionId: string) {
    const adv = await this.approvedAdvertiser(userId);
    let session: Stripe.Checkout.Session;
    try {
      session = await this.stripe.client.checkout.sessions.retrieve(sessionId);
    } catch {
      throw new NotFoundException('Payment not found');
    }
    if (session.metadata?.advertiserId !== adv.id) throw new NotFoundException('Payment not found');
    await this.fulfil(session);
    return this.summary(userId);
  }

  // ---------- Stripe webhook ----------

  async handleEvent(event: Stripe.Event) {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.fulfil(event.data.object);
        break;
      case 'checkout.session.async_payment_failed':
        await this.markUnpaid(event.data.object, 'failed');
        break;
      case 'checkout.session.expired':
        await this.markUnpaid(event.data.object, 'expired');
        break;
      case 'invoice.finalized':
      case 'invoice.paid':
        await this.saveInvoice(event.data.object);
        break;
      default:
        // other events are ignored
        break;
    }
  }

  /**
   * Marks the payment paid and adds the money to the balance — exactly once,
   * even if Stripe sends the event twice or confirm() runs at the same time.
   */
  private async fulfil(session: Stripe.Checkout.Session) {
    const paymentId = session.metadata?.paymentId ?? session.client_reference_id;
    if (!paymentId) return;
    if (session.payment_status !== 'paid') return; // e.g. bank transfer still on the way
    if (session.currency !== 'aed') {
      this.logger.error(`Session ${session.id} is in ${session.currency}, expected aed — not credited`);
      return;
    }

    // Use Stripe's numbers (what was really charged)
    const amount = fromFils(session.amount_subtotal ?? 0);
    const vat = fromFils(session.total_details?.amount_tax ?? 0);
    const total = fromFils(session.amount_total ?? 0);
    const pi = session.payment_intent;

    const credited = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.payment.updateMany({
        where: { id: paymentId, status: { in: ['pending', 'expired', 'failed'] } },
        data: {
          status: 'paid',
          paidAt: new Date(),
          amount,
          vatAmount: vat,
          total,
          stripeCheckoutSessionId: session.id,
          stripePaymentIntentId: typeof pi === 'string' ? pi : (pi?.id ?? null),
        },
      });
      if (changed.count === 0) return null; // already credited
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const adv = await tx.advertiserProfile.update({
        where: { id: payment.advertiserId },
        data: { balance: { increment: amount } },
      });
      return adv;
    });

    if (credited) {
      this.logger.log(`${credited.companyName}: ${aed(amount)} added (paid ${aed(total)} incl. VAT)`);
      await this.notifications.notify({
        userId: credited.userId,
        type: 'payment_received',
        message: `${aed(amount)} added to your ad balance`,
      });
    }

    // Save the invoice links (also done by the invoice.* webhooks)
    const invoiceId = typeof session.invoice === 'string' ? session.invoice : session.invoice?.id;
    if (invoiceId) {
      try {
        await this.saveInvoice(await this.stripe.client.invoices.retrieve(invoiceId));
      } catch (e) {
        this.logger.warn(`Could not load invoice ${invoiceId}: ${(e as Error).message}`);
      }
    }
  }

  private async markUnpaid(session: Stripe.Checkout.Session, status: 'failed' | 'expired') {
    const paymentId = session.metadata?.paymentId ?? session.client_reference_id;
    if (!paymentId) return;
    await this.prisma.payment.updateMany({ where: { id: paymentId, status: 'pending' }, data: { status } });
  }

  private async saveInvoice(invoice: Stripe.Invoice) {
    const paymentId = invoice.metadata?.paymentId;
    if (!paymentId || !invoice.id) return;
    await this.prisma.payment.updateMany({
      where: { id: paymentId },
      data: {
        stripeInvoiceId: invoice.id,
        invoiceNumber: invoice.number ?? null,
        invoiceUrl: invoice.hosted_invoice_url ?? null,
        invoicePdfUrl: invoice.invoice_pdf ?? null,
      },
    });
  }

  // ---------- helpers ----------

  private async approvedAdvertiser(userId: string) {
    const adv = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    if (!adv || adv.status !== 'approved') throw new ForbiddenException('Your advertiser account is not approved yet');
    return adv;
  }

  /**
   * Creates (first time) or updates the Stripe customer, so the invoice shows the
   * company name, billing email, address and UAE TRN.
   */
  async syncCustomer(adv: AdvertiserProfile) {
    const stripe = this.stripe.client;
    const details = {
      name: adv.companyName,
      email: adv.billingEmail,
      address: adv.billingAddress ? { line1: adv.billingAddress.slice(0, 200), country: 'AE' } : undefined,
      preferred_locales: ['en'],
      metadata: { advertiserId: adv.id, userId: adv.userId },
    };

    let id = adv.stripeCustomerId;
    if (id) {
      await stripe.customers.update(id, details);
    } else {
      id = (await stripe.customers.create(details)).id;
      await this.prisma.advertiserProfile.update({ where: { id: adv.id }, data: { stripeCustomerId: id } });
    }

    // UAE TRN → printed on the invoice as "AE TRN 1000…"
    if (adv.vatNumber) {
      try {
        const ids = await stripe.customers.listTaxIds(id, { limit: 10 });
        if (!ids.data.some((t) => t.type === 'ae_trn' && t.value === adv.vatNumber)) {
          await stripe.customers.createTaxId(id, { type: 'ae_trn', value: adv.vatNumber });
        }
      } catch (e) {
        // A bad TRN must not block the payment; the invoice just won't show it.
        this.logger.warn(`Could not add TRN to Stripe customer ${id}: ${(e as Error).message}`);
      }
    }
    return id;
  }

  private view(p: Payment) {
    return {
      id: p.id,
      amount: Number(p.amount),
      vatAmount: Number(p.vatAmount),
      total: Number(p.total),
      currency: p.currency.toUpperCase(),
      status: p.status,
      /** set for monthly plan invoices */
      planName: p.planName,
      invoiceNumber: p.invoiceNumber,
      invoiceUrl: p.invoiceUrl,
      invoicePdfUrl: p.invoicePdfUrl,
      createdAt: p.createdAt,
      paidAt: p.paidAt,
    };
  }
}
