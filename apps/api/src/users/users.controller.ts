import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard';
import { UserWithProfile } from '../models';
import { AvatarDto, LawyerApplicationDto, UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

class RejectDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  // ---------- the logged-in user ----------

  /** Profile page data */
  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: UserWithProfile) {
    return this.users.me(user.id);
  }

  /** Change name / phone / city */
  @Patch('me')
  @UseGuards(AuthGuard)
  update(@CurrentUser() user: UserWithProfile, @Body() dto: UpdateProfileDto) {
    return this.users.update(user, dto);
  }

  /** Set the profile photo: send the key of an image uploaded with POST /uploads/presign */
  @Put('me/avatar')
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setAvatar(@CurrentUser() user: UserWithProfile, @Body() dto: AvatarDto) {
    return this.users.setAvatar(user, dto.key);
  }

  /** Remove the profile photo (initials are shown instead) */
  @Delete('me/avatar')
  @UseGuards(AuthGuard)
  removeAvatar(@CurrentUser() user: UserWithProfile) {
    return this.users.removeAvatar(user);
  }

  /** Apply for the Verified Lawyer badge (emails the sales team) */
  @Post('me/lawyer-application')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  apply(@CurrentUser() user: UserWithProfile, @Body() dto: LawyerApplicationDto) {
    return this.users.applyAsLawyer(user, dto);
  }

  // ---------- admin ----------

  /** Lawyer applications waiting for the verification call */
  @Get('pending-lawyers')
  @UseGuards(AuthGuard)
  @Roles('admin')
  pendingLawyers() {
    return this.users.pendingLawyers();
  }

  /** Approve after the call: gives the Verified Lawyer badge */
  @Patch(':id/verify')
  @UseGuards(AuthGuard)
  @Roles('admin')
  verify(@Param('id') id: string, @CurrentUser() admin: UserWithProfile) {
    return this.users.approve(id, admin.id);
  }

  /** Reject an application (the user sees the reason and can apply again) */
  @Patch(':id/reject-lawyer')
  @UseGuards(AuthGuard)
  @Roles('admin')
  reject(@Param('id') id: string, @CurrentUser() admin: UserWithProfile, @Body() dto: RejectDto) {
    return this.users.reject(id, admin.id, dto.reason);
  }
}
