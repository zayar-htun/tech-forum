import { BadRequestException, Controller, Headers, HttpCode, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { BillingService } from './billing.service';
import { StripeService } from './stripe.service';
import { SubscriptionsService } from './subscriptions.service';

/**
 * Stripe calls this after a payment: POST /api/payments/stripe/webhook
 * Add it in Stripe → Developers → Webhooks with these events:
 *   checkout.session.completed, checkout.session.async_payment_succeeded,
 *   checkout.session.async_payment_failed, checkout.session.expired,
 *   invoice.finalized, invoice.paid (wallet top-ups only),
 *   payment_intent.succeeded (monthly plans: the safety net if the page closed during payment)
 *
 * No ADS_ENABLED check here: a payment made just before ads were switched off
 * must still be credited.
 */
@Controller('payments/stripe')
@SkipThrottle()
export class StripeWebhookController {
  constructor(
    private stripe: StripeService,
    private billing: BillingService,
    private subscriptions: SubscriptionsService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    if (!req.rawBody) throw new BadRequestException('Missing body');
    const event = this.stripe.verifyWebhook(req.rawBody, signature);
    await this.route(event);
    return { received: true };
  }

  /** Plan payments → SubscriptionsService; wallet top-ups → BillingService */
  private async route(event: Stripe.Event) {
    if (event.type === 'payment_intent.succeeded') return this.subscriptions.onPaymentSucceeded(event.data.object);
    return this.billing.handleEvent(event);
  }
}
