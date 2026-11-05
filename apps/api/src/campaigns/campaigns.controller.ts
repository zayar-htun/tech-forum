import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { AdsEnabledGuard } from '../common/ads-enabled.guard';
import { UserWithProfile } from '../models';
import { CampaignDto, RejectCampaignDto } from './campaigns.dto';
import { CampaignsService } from './campaigns.service';

/**
 * Ad campaigns. Advertisers (approved) create and manage their own;
 * admins review them. All off unless ADS_ENABLED=true.
 */
@Controller('campaigns')
@UseGuards(AdsEnabledGuard, AuthGuard)
export class CampaignsController {
  constructor(private campaigns: CampaignsService) {}

  /** Choices for the Create ad form (goals, topics, emirates, buttons, limits) */
  @Get('options')
  options() {
    return this.campaigns.options();
  }

  // ---------- admin (declared before :id routes) ----------

  @Get('review/pending')
  @Roles('admin')
  pending() {
    return this.campaigns.pendingReview();
  }

  @Patch(':id/approve')
  @Roles('admin')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: UserWithProfile) {
    return this.campaigns.approve(id, admin.id);
  }

  @Patch(':id/reject')
  @Roles('admin')
  reject(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: UserWithProfile, @Body() dto: RejectCampaignDto) {
    return this.campaigns.reject(id, admin.id, dto.reason);
  }

  // ---------- advertiser ----------

  /** My campaigns */
  @Get()
  list(@CurrentUser() user: UserWithProfile) {
    return this.campaigns.list(user.id);
  }

  /** Create (submit: true = send for review, false = draft) */
  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@CurrentUser() user: UserWithProfile, @Body() dto: CampaignDto) {
    return this.campaigns.create(user.id, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.get(user.id, id);
  }

  @Put(':id')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  update(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CampaignDto) {
    return this.campaigns.update(user.id, id, dto);
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.pause(user.id, id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.resume(user.id, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.remove(user.id, id);
  }
}
