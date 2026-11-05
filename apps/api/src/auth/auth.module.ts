import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { GoogleService } from './google.service';
import { OtpService } from './otp.service';

@Global()
@Module({
  imports: [
    JwtModule.register({
      // IMPORTANT: set JWT_SECRET in production.
      secret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me',
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, OtpService, GoogleService],
  exports: [AuthGuard, JwtModule],
})
export class AuthModule {}
