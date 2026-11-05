import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { toPublicUser } from '../database/public-user';
import { Role, UserWithProfile } from '../models';
import { GoogleAuthDto, RequestOtpDto, VerifyOtpDto } from './auth.dto';
import { GoogleService } from './google.service';
import { OtpService } from './otp.service';

export interface JwtPayload {
  sub: string;
  role: Role;
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private otp: OtpService,
    private google: GoogleService,
  ) {}

  // ---------- Email OTP ----------

  /** Always sends a code (even if no account exists), so this can't be used to check who is registered. */
  requestOtp(dto: RequestOtpDto) {
    return this.otp.send(dto.email);
  }

  async verifyOtp(dto: VerifyOtpDto) {
    // For sign-up, check the form BEFORE using up the code.
    if (dto.mode === 'signup' && !dto.name?.trim()) {
      throw new BadRequestException('Please enter your name');
    }

    await this.otp.verify(dto.email, dto.code);

    let user = await this.findByEmail(dto.email);
    let isNewUser = false;

    if (!user) {
      if (dto.mode === 'login') {
        throw new NotFoundException('No account found with this email. Please sign up first.');
      }
      user = await this.createUser({
        email: dto.email,
        name: dto.name!.trim(),
        role: dto.role ?? 'user',
        authProvider: 'email_otp',
      });
      isNewUser = true;
    } else if (!user.emailVerified) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: true },
        include: { lawyerProfile: true },
      });
    }
    // Signing up with an email that already has an account simply logs in.
    return this.startSession(user, isNewUser);
  }

  // ---------- Google ----------

  async googleSignIn(dto: GoogleAuthDto) {
    const profile = await this.google.verify(dto.credential);

    // 1) already linked to this Google account
    let user = await this.prisma.user.findUnique({
      where: { googleId: profile.googleId },
      include: { lawyerProfile: true },
    });
    let isNewUser = false;

    if (!user) {
      const byEmail = await this.findByEmail(profile.email);
      if (byEmail) {
        // 2) same email signed up with OTP before → link Google to that account
        user = await this.prisma.user.update({
          where: { id: byEmail.id },
          data: { googleId: profile.googleId, emailVerified: true, avatarUrl: byEmail.avatarUrl ?? profile.picture },
          include: { lawyerProfile: true },
        });
      } else {
        // 3) brand new user
        user = await this.createUser({
          email: profile.email,
          name: profile.name,
          role: dto.role ?? 'user',
          authProvider: 'google',
          googleId: profile.googleId,
          avatarUrl: profile.picture,
        });
        isNewUser = true;
      }
    }
    return this.startSession(user, isNewUser);
  }

  // ---------- helpers ----------

  private findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email }, include: { lawyerProfile: true } });
  }

  private createUser(data: {
    email: string;
    name: string;
    role: 'user' | 'lawyer';
    authProvider: 'email_otp' | 'google';
    googleId?: string;
    avatarUrl?: string;
  }) {
    return this.prisma.user.create({
      data: {
        ...data,
        emailVerified: true, // proven by the OTP or by Google
        // Lawyers get a profile that stays "pending" until an admin verifies their licence.
        lawyerProfile: data.role === 'lawyer' ? { create: {} } : undefined,
      },
      include: { lawyerProfile: true },
    });
  }

  private async startSession(user: UserWithProfile, isNewUser: boolean) {
    if (user.status !== 'active') throw new UnauthorizedException('This account is not active');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const payload: JwtPayload = { sub: user.id, role: user.role };
    return { token: this.jwt.sign(payload), user: toPublicUser(user), isNewUser };
  }
}
