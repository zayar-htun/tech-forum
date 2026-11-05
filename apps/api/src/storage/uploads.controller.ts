import { Body, Controller, Headers, HttpCode, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsInt, IsString, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { UserWithProfile } from '../models';
import { StorageService } from './storage.service';

class PresignDto {
  /** e.g. "image/jpeg", "video/mp4" */
  @IsString()
  @MaxLength(100)
  contentType: string;

  /** File size in bytes */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  size: number;
}

@Controller('uploads')
export class UploadsController {
  constructor(private storage: StorageService) {}

  /**
   * Step 1 of an upload: get a signed link.
   * The browser then PUTs the file to `uploadUrl` with the given headers,
   * and sends the returned `key` when creating the question.
   */
  @Post('presign')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  presign(@CurrentUser() user: UserWithProfile, @Body() dto: PresignDto) {
    return this.storage.presign(user.id, dto.contentType, dto.size);
  }

  /** Development only: receives the file when STORAGE_DRIVER=local (S3 receives it in production). */
  @Put('local')
  saveLocal(
    @Query() q: { key: string; size: string; exp: string; sig: string },
    @Headers('content-type') contentType: string,
    @Req() req: Request,
  ) {
    return this.storage.saveLocal(q, (contentType ?? '').split(';')[0].trim(), req.body);
  }
}