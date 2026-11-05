import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AdsEnabledGuard } from '../common/ads-enabled.guard';
import { UserWithProfile } from '../models';
import { BUSINESS_TYPES, MONTHLY_BUDGETS } from './advertiser-options';
import { AdvertiserApplicationDto, RejectAdvertiserDto } from './advertisers.dto';
import { AdvertisersService } from './advertisers.service';

/** All advertiser endpoints are off unless ADS_ENABLED=true. */
@Controller('advertisers')
@UseGuards(AdsEnabledGuard)
export class AdvertisersController {
  constructor(private advertisers: AdvertisersService) {}

  /** Choices for the application form */
  @Get('options')
  options() {
    return { businessTypes: BUSINESS_TYPES, monthlyBudgets: MONTHLY_BUDGETS };
  }

  /** My advertiser account (null if I never applied) */
  @Get('me')
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: UserWithProfile) {
    return { advertiser: await this.advertisers.me(user.id) };
  }

  /** Apply for an advertiser account (emails the sales team) */
  @Post('me/application')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  apply(@CurrentUser() user: UserWithProfile, @Body() dto: AdvertiserApplicationDto) {
    return this.advertisers.apply(user, dto);
  }

  // ---------- admin ----------

  @Get('pending')
  @UseGuards(AuthGuard)
  @Roles('admin')
  pending() {
    return this.advertisers.pending();
  }

  @Patch(':userId/approve')
  @UseGuards(AuthGuard)
  @Roles('admin')
  approve(@Param('userId') userId: string, @CurrentUser() admin: UserWithProfile) {
    return this.advertisers.approve(userId, admin.id);
  }

  @Patch(':userId/reject')
  @UseGuards(AuthGuard)
  @Roles('admin')
  reject(@Param('userId') userId: string, @CurrentUser() admin: UserWithProfile, @Body() dto: RejectAdvertiserDto) {
    return this.advertisers.reject(userId, admin.id, dto.reason);
  }
}