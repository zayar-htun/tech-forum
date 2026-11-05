import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import { adsEnabled, AdsEnabledGuard } from '../common/ads-enabled.guard';
import { AdServingService } from './ad-serving.service';
import { isBot } from './ad-token';

class ServeQueryDto {
  @IsIn(['question_list_inline', 'question_page'])
  placement: 'question_list_inline' | 'question_page';

  /** topic slug of the page, if it has one */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  /** the question's location text, e.g. "Dubai, UAE" */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  where?: string;

  @IsOptional()
  @IsIn(['en', 'ar'])
  lang?: 'en' | 'ar';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  count?: number;
}

class TokenDto {
  @IsString()
  @MaxLength(600)
  token: string;
}

const WEB = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');

/** Public ad endpoints used by the forum (no login needed). */
@Controller('ads')
export class AdServingController {
  constructor(private ads: AdServingService) {}

  /** Ads to show on a page: GET /api/ads/serve?placement=question_page&category=property&where=Dubai */
  @Get('serve')
  @UseGuards(AdsEnabledGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async serve(@Query() q: ServeQueryDto) {
    return { ads: await this.ads.serve({ ...q, count: q.count ?? 1 }) };
  }

  /** The forum calls this when an ad has been visible on screen for a moment */
  @Post('view')
  @HttpCode(204)
  @UseGuards(AdsEnabledGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async view(@Body() dto: TokenDto, @Headers('user-agent') ua?: string) {
    if (!isBot(ua)) await this.ads.view(dto.token);
  }

  /**
   * Ad links point here: counts the click, then sends the visitor to the advertiser.
   * Always redirects (even if advertising was just switched off), so links never break.
   */
  @Get('click/:token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async click(@Param('token') token: string, @Res() res: Response, @Headers('user-agent') ua?: string) {
    const target = await this.ads.click(token, adsEnabled() && !isBot(ua));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.redirect(302, target ?? WEB);
  }
}
