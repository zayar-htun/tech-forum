import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Stripe from 'stripe';
import { VAT_PERCENT } from './billing-rules';

/**
 * The one place that talks to Stripe.
 *
 *   STRIPE_SECRET_KEY      sk_test_… (testing) or sk_live_… (real money)
 *   STRIPE_WEBHOOK_SECRET  whsec_… from Stripe → Developers → Webhooks (or `stripe listen`)
 *   STRIPE_VAT_TAX_RATE_ID optional txr_…; if empty, a "VAT 5%" tax rate is found or created for you
 */
@Injectable()
export class StripeService {
  private readonly logger = new Logger('Stripe');
  private stripe: Stripe | null = null;
  private vatRate: Promise<string | null> | null = null;

  /** true when STRIPE_SECRET_KEY is set */
  get enabled() {
    return !!process.env.STRIPE_SECRET_KEY;
  }

  get client(): Stripe {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new ServiceUnavailableException('Online payments are not set up yet. Please contact our team.');
    }
    this.stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, {
      appInfo: { name: process.env.SITE_NAME ?? 'LegalForum' },
      maxNetworkRetries: 2,
    });
    return this.stripe;
  }

  /** Checks the webhook really came from Stripe (signature + timestamp). */
  verifyWebhook(rawBody: Buffer, signature: string | undefined): Stripe.Event {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new ServiceUnavailableException('STRIPE_WEBHOOK_SECRET is not set');
    if (!signature) throw new BadRequestException('Missing Stripe-Signature header');
    try {
      return this.client.webhooks.constructEvent(rawBody, signature, secret);
    } catch (e) {
      throw new BadRequestException(`Webhook signature check failed: ${(e as Error).message}`);
    }
  }

  /**
   * The "VAT 5%" tax rate put on every top-up, so the Stripe invoice shows
   * subtotal, VAT and total properly. Looked up once and cached.
   */
  vatTaxRateId(): Promise<string | null> {
    if (VAT_PERCENT <= 0) return Promise.resolve(null);
    if (process.env.STRIPE_VAT_TAX_RATE_ID) return Promise.resolve(process.env.STRIPE_VAT_TAX_RATE_ID);
    this.vatRate ??= this.findOrCreateVatRate().catch((e) => {
      this.vatRate = null; // try again next time
      throw e;
    });
    return this.vatRate;
  }

  private async findOrCreateVatRate() {
    const list = await this.client.taxRates.list({ active: true, limit: 100 });
    const found = list.data.find(
      (r) => r.metadata?.app === 'legal-forum' && r.percentage === VAT_PERCENT && !r.inclusive,
    );
    if (found) return found.id;
    const created = await this.client.taxRates.create({
      display_name: 'VAT',
      description: `UAE VAT ${VAT_PERCENT}%`,
      percentage: VAT_PERCENT,
      inclusive: false,
      country: 'AE',
      jurisdiction: 'UAE',
      tax_type: 'vat',
      metadata: { app: 'legal-forum' },
    });
    this.logger.log(`Created Stripe tax rate ${created.id} (VAT ${VAT_PERCENT}%)`);
    return created.id;
  }
}
