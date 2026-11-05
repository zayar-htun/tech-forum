import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsISO8601, IsOptional, IsString } from 'class-validator';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { NotificationType, UserWithProfile } from '../models';
import { NOTIFICATION_TYPES } from './notification-types';
import { NotificationsService } from './notifications.service';

class ListQuery {
  /** Load older notifications: pass the `nextBefore` value from the previous page */
  @IsOptional()
  @IsISO8601()
  before?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  unread?: boolean;
}

class MarkReadDto {
  /** Leave empty to mark everything as read */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  ids?: string[];
}

class SettingDto {
  @IsOptional()
  @IsBoolean()
  inApp?: boolean;

  @IsOptional()
  @IsBoolean()
  email?: boolean;
}

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: UserWithProfile, @Query() q: ListQuery) {
    return this.notifications.list(user.id, { before: q.before, unreadOnly: q.unread });
  }

  /** For the 🔔 badge. The website calls this every minute. */
  @Get('unread-count')
  unread(@CurrentUser() user: UserWithProfile) {
    return this.notifications.unreadCount(user.id);
  }

  @Post('read')
  @HttpCode(200)
  markRead(@CurrentUser() user: UserWithProfile, @Body() dto: MarkReadDto) {
    return this.notifications.markRead(user.id, dto.ids);
  }

  @Get('settings')
  settings(@CurrentUser() user: UserWithProfile) {
    return this.notifications.settings(user.id);
  }

  @Patch('settings/:type')
  updateSetting(@CurrentUser() user: UserWithProfile, @Param('type') type: string, @Body() dto: SettingDto) {
    if (!(type in NOTIFICATION_TYPES)) throw new BadRequestException('Unknown notification type');
    return this.notifications.updateSetting(user.id, type as NotificationType, dto);
  }
}