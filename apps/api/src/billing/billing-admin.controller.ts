import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import type { Response } from 'express';
import { AuthGuard, Roles } from '../auth/auth.guard';
import { AdsEnabledGuard } from '../common/ads-enabled.guard';
import { CardsService } from './cards.service';
import { InvoicesService } from './invoices.service';
import { sendPdf } from './plans.controller';
import { RenewalJob } from './renewal.job';
import { SubscriptionsService } from './subscriptions.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class AdminCancelDto {
  @IsIn(['now', 'period_end'])
  when: 'now' | 'period_end';

  @Transform(trim)
  @IsString()
  @Length(3, 200)
  reason: string;
}

class ExtendDto {
  @IsInt()
  @Min(1)
  @Max(365)
  days: number;
}

class AdminPlanDto {
  @IsString()
  @Matches(/^[a-z0-9_]{2,40}$/)
  plan: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{1,60}$/)
  sponsorTopic?: string;
}

class CreditDto {
  @Transform(trim)
  @IsString()
  @Length(3, 300)
  reason: string;

  /** also refund the card payment */
  @IsBoolean()
  refund: boolean;

  /** also end the plan straight away */
  @IsBoolean()
  cancelPlan: boolean;
}

class InvoiceFilter {
  @IsOptional()
  @IsIn(['open', 'paid', 'void', 'credited', 'issued'])
  status?: string;

  @IsOptional()
  @IsIn(['invoice', 'credit_note'])
  type?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  q?: string;
}

/** Forum admin → Billing: every subscription and invoice. Admins only. */
@Controller('admin/billing')
@UseGuards(AdsEnabledGuard, AuthGuard)
@Roles('admin')
export class BillingAdminController {
  constructor(
    private subscriptions: SubscriptionsService,
    private invoices: InvoicesService,
    private job: RenewalJob,
    private cards: CardsService,
  ) {}

  // ---------- clean-up of the earlier Stripe-subscription version ----------

  /** List subscriptions still running in Stripe (they would charge twice) */
  @Get('stripe-subscriptions')
  legacy() {
    return this.cards.legacyStripeSubscriptions(false);
  }

  /** Cancel all of them now (no refund, no proration) */
  @Post('stripe-subscriptions/cancel')
  @HttpCode(200)
  cancelLegacy() {
    return this.cards.legacyStripeSubscriptions(true);
  }

  // ---------- subscriptions ----------

  @Get('subscriptions')
  subs(@Query('status') status?: string) {
    return this.subscriptions.adminList(['active', 'past_due', 'canceled'].includes(status ?? '') ? status : undefined);
  }

  @Post('subscriptions/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminCancelDto) {
    return this.subscriptions.adminCancel(id, dto.when, dto.reason);
  }

  /** Undo "ends at period end" */
  @Post('subscriptions/:id/resume')
  @HttpCode(200)
  resume(@Param('id', ParseUUIDPipe) id: string) {
    return this.subscriptions.adminResume(id);
  }

  /** Free days: moves the renewal date */
  @Post('subscriptions/:id/extend')
  @HttpCode(200)
  extend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ExtendDto) {
    return this.subscriptions.adminExtend(id, dto.days);
  }

  /** Change plan now, no charge */
  @Post('subscriptions/:id/plan')
  @HttpCode(200)
  changePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminPlanDto) {
    return this.subscriptions.adminChangePlan(id, dto.plan, dto.sponsorTopic);
  }

  /** Charge a failed renewal again now */
  @Post('subscriptions/:id/retry')
  @HttpCode(200)
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.subscriptions.adminRetry(id);
  }

  /** Run renewals / retries / endings now (normally every 15 minutes) */
  @Post('run')
  @HttpCode(200)
  run() {
    return this.job.run();
  }

  // ---------- invoices ----------

  @Get('invoices')
  list(@Query() q: InvoiceFilter) {
    return this.invoices.adminList(q);
  }

  @Get('invoices/:id/pdf')
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    sendPdf(res, await this.invoices.pdf(id));
  }

  @Post('invoices/:id/resend')
  @HttpCode(200)
  async resend(@Param('id', ParseUUIDPipe) id: string) {
    await this.invoices.email(id);
    return { ok: true };
  }

  /** An unpaid invoice that will never be paid */
  @Post('invoices/:id/void')
  @HttpCode(200)
  async void(@Param('id', ParseUUIDPipe) id: string) {
    await this.invoices.void(id, 'Voided by admin');
    return { ok: true };
  }

  /** Credit note (+ optional card refund, + optionally end the plan) */
  @Post('invoices/:id/credit-note')
  @HttpCode(200)
  credit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreditDto) {
    return this.subscriptions.adminCredit(id, dto.reason, dto.refund, dto.cancelPlan);
  }
}
