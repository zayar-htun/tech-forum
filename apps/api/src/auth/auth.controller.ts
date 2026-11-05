import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { toPublicUser } from '../database/public-user';
import { UserWithProfile } from '../models';
import { GoogleAuthDto, RequestOtpDto, VerifyOtpDto } from './auth.dto';
import { AuthGuard, CurrentUser } from './auth.guard';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  /** Send a 6-digit code to an email. Max 5 requests per minute per IP. */
  @Post('otp/request')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto);
  }

  /** Check the code → returns { token, user, isNewUser }. Max 10 tries per minute per IP. */
  @Post('otp/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto);
  }

  /** Sign up / log in with the credential from the Google button → { token, user, isNewUser } */
  @Post('google')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  google(@Body() dto: GoogleAuthDto) {
    return this.auth.googleSignIn(dto);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: UserWithProfile) {
    return toPublicUser(user);
  }
}
