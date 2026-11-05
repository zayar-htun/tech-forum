import { Module } from '@nestjs/common';
import { BillingAdminController } from './billing-admin.controller';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { CardsService } from './cards.service';
import { InvoicesService } from './invoices.service';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { RenewalJob } from './renewal.job';
import { StripeService } from './stripe.service';
import { StripeWebhookController } from './stripe-webhook.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  controllers: [BillingController, StripeWebhookController, PlansController, BillingAdminController],
  providers: [BillingService, StripeService, PlansService, SubscriptionsService, CardsService, InvoicesService, RenewalJob],
  exports: [BillingService, PlansService, SubscriptionsService],
})
export class BillingModule {}
