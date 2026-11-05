import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AdsEnabledGuard } from '../common/ads-enabled.guard';
import { UserWithProfile } from '../models';
import { CardsService } from './cards.service';
import { InvoicesService } from './invoices.service';
import { PlansService } from './plans.service';
import { SubscriptionsService } from './subscriptions.service';

class ChoosePlanDto {
  @IsString()
  @Matches(/^[a-z0-9_]{2,40}$/)
  plan: string;

  /** Topic Sponsor only: the topic slug */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{1,60}$/)
  sponsorTopic?: string;
}

class CancelDto {
  @IsBoolean()
  cancel: boolean;
}

class ConfirmPaymentDto {
  @IsString()
  @Matches(/^[0-9a-f-]{36}$/)
  invoiceId: string;
}

class SavedCardDto {
  @IsString()
  @Matches(/^pm_[A-Za-z0-9_]+$/)
  paymentMethodId: string;

  @IsOptional()
  @IsBoolean()
  makeDefault?: boolean;
}

/** Admin edits a plan. null for maxActiveAds / maxTopics = unlimited. */
class UpdatePlanDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 40)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(5, 200)
  description?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(100_000)
  priceAed?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  @Max(1000)
  maxActiveAds?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  @Max(50)
  maxTopics?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  weight?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

const pdf = (res: Response, file: { file: Buffer; name: string }) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${file.name}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(file.file);
};

/** Monthly ad plans, cards and invoices for advertisers. Off when ADS_ENABLED isn't true. */
@Controller()
@UseGuards(AdsEnabledGuard)
export class PlansController {
  constructor(
    private plans: PlansService,
    private subscriptions: SubscriptionsService,
    private cards: CardsService,
    private invoices: InvoicesService,
  ) {}

  /** The plans page: plans + topics already sponsored (public) */
  @Get('ad-plans')
  list() {
    return this.plans.publicList();
  }

  @Get('ad-plans/admin')
  @UseGuards(AuthGuard)
  @Roles('admin')
  adminList() {
    return this.plans.adminList();
  }

  @Patch('ad-plans/:id')
  @UseGuards(AuthGuard)
  @Roles('admin')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.plans.adminUpdate(id, dto);
  }

  // ---------- my plan ----------

  @Get('advertisers/me/plan')
  @UseGuards(AuthGuard)
  mine(@CurrentUser() user: UserWithProfile) {
    return this.subscriptions.mine(user.id);
  }

  /**
   * Start a plan with the saved card.
   * → { result: "paid" } or { result: "requires_action", clientSecret, invoiceId } (page does 3-D Secure,
   *   then calls /plan/confirm-payment). A declined card answers 402 with the bank's message.
   */
  @Post('advertisers/me/plan/subscribe')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  subscribe(@CurrentUser() user: UserWithProfile, @Body() dto: ChoosePlanDto) {
    return this.subscriptions.subscribe(user.id, dto.plan, dto.sponsorTopic);
  }

  @Post('advertisers/me/plan/confirm-payment')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  confirm(@CurrentUser() user: UserWithProfile, @Body() dto: ConfirmPaymentDto) {
    return this.subscriptions.confirmPayment(user.id, dto.invoiceId);
  }

  /** Upgrade (pay the difference now) or downgrade (from the next renewal) */
  @Post('advertisers/me/plan/change')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  change(@CurrentUser() user: UserWithProfile, @Body() dto: ChoosePlanDto) {
    return this.subscriptions.change(user.id, dto.plan, dto.sponsorTopic);
  }

  /** { cancel: true } = end at the end of the paid month; false = keep the plan */
  @Post('advertisers/me/plan/cancel')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  cancel(@CurrentUser() user: UserWithProfile, @Body() dto: CancelDto) {
    return this.subscriptions.setCancel(user.id, dto.cancel);
  }

  /** Past due: pay the open renewal now (after updating the card) */
  @Post('advertisers/me/plan/pay-now')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  payNow(@CurrentUser() user: UserWithProfile) {
    return this.subscriptions.payNow(user.id);
  }

  // ---------- my cards ----------

  @Get('advertisers/me/cards')
  @UseGuards(AuthGuard)
  async listCards(@CurrentUser() user: UserWithProfile) {
    return this.cards.list(await this.subscriptions.approvedAdvertiser(user.id));
  }

  /** Step 1 of adding a card → { clientSecret } for Stripe's card field on the page */
  @Post('advertisers/me/cards/setup')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async setup(@CurrentUser() user: UserWithProfile) {
    return this.cards.setupIntent(await this.subscriptions.approvedAdvertiser(user.id));
  }

  /** Step 2: the card was confirmed on the page → save it */
  @Post('advertisers/me/cards')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async saved(@CurrentUser() user: UserWithProfile, @Body() dto: SavedCardDto) {
    return this.cards.saved(await this.subscriptions.approvedAdvertiser(user.id), dto.paymentMethodId, dto.makeDefault ?? false);
  }

  @Post('advertisers/me/cards/:pm/default')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async makeDefault(@CurrentUser() user: UserWithProfile, @Param('pm') pm: string) {
    return this.cards.makeDefault(await this.subscriptions.approvedAdvertiser(user.id), pm);
  }

  @Delete('advertisers/me/cards/:pm')
  @UseGuards(AuthGuard)
  async removeCard(@CurrentUser() user: UserWithProfile, @Param('pm') pm: string) {
    return this.cards.remove(await this.subscriptions.approvedAdvertiser(user.id), pm);
  }

  // ---------- my invoices ----------

  @Get('advertisers/me/invoices')
  @UseGuards(AuthGuard)
  async myInvoices(@CurrentUser() user: UserWithProfile) {
    return this.invoices.forAdvertiser((await this.subscriptions.approvedAdvertiser(user.id)).id);
  }

  @Get('advertisers/me/invoices/:id/pdf')
  @UseGuards(AuthGuard)
  async myPdf(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const adv = await this.subscriptions.approvedAdvertiser(user.id);
    pdf(res, await this.invoices.pdf(id, adv.id));
  }
}

export { pdf as sendPdf };
