import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { AdsEnabledGuard } from '../common/ads-enabled.guard';
import { UserWithProfile } from '../models';
import { ConfirmTopUpDto, TopUpDto } from './billing.dto';
import { BillingService } from './billing.service';

/** Wallet endpoints for approved advertisers (Ads Manager → Billing). */
@Controller('advertisers/me')
@UseGuards(AdsEnabledGuard, AuthGuard)
export class BillingController {
  constructor(private billing: BillingService) {}

  /** Balance, top-up limits and payment history with invoice links */
  @Get('billing')
  summary(@CurrentUser() user: UserWithProfile) {
    return this.billing.summary(user.id);
  }

  /** Start a top-up → { url } of the Stripe payment page */
  @Post('topups')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  topUp(@CurrentUser() user: UserWithProfile, @Body() dto: TopUpDto) {
    return this.billing.topUp(user.id, dto.amount);
  }

  /** After returning from Stripe: check the payment and credit the balance if paid */
  @Post('topups/confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  confirm(@CurrentUser() user: UserWithProfile, @Body() dto: ConfirmTopUpDto) {
    return this.billing.confirm(user.id, dto.sessionId);
  }
}
