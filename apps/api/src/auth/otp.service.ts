import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { otpEmail } from '../mail/templates';

// ----- rules (change here) -----
const CODE_LENGTH = 6;
const EXPIRES_MINUTES = 5;
const MAX_ATTEMPTS = 5; // wrong guesses before the code is blocked
const RESEND_SECONDS = 60; // wait between two codes to the same email
const MAX_PER_HOUR = 5; // codes per email per hour

/** Sends and checks one-time email codes. Only an HMAC of each code is stored. */
@Injectable()
export class OtpService {
  private readonly secret = process.env.OTP_SECRET ?? process.env.JWT_SECRET ?? 'dev-only-secret-change-me';

  constructor(private prisma: PrismaService, private mail: MailService) {}

  async send(email: string) {
    const now = Date.now();

    const last = await this.prisma.otpCode.findFirst({ where: { email }, orderBy: { createdAt: 'desc' } });
    if (last && now - last.createdAt.getTime() < RESEND_SECONDS * 1000) {
      const wait = Math.ceil((RESEND_SECONDS * 1000 - (now - last.createdAt.getTime())) / 1000);
      throw new HttpException(
        { message: `Please wait ${wait} seconds before requesting a new code`, retryAfter: wait },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const lastHour = await this.prisma.otpCode.count({
      where: { email, createdAt: { gt: new Date(now - 3600_000) } },
    });
    if (lastHour >= MAX_PER_HOUR) {
      throw new HttpException('Too many codes requested. Please try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = randomInt(0, 10 ** CODE_LENGTH).toString().padStart(CODE_LENGTH, '0');

    // Only the newest code should work: retire older unused ones.
    await this.prisma.otpCode.updateMany({ where: { email, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.otpCode.create({
      data: { email, codeHash: this.hash(email, code), expiresAt: new Date(now + EXPIRES_MINUTES * 60_000) },
    });

    await this.mail.send(otpEmail(email, code, EXPIRES_MINUTES));
    return { sent: true, expiresInSeconds: EXPIRES_MINUTES * 60, resendInSeconds: RESEND_SECONDS };
  }

  /** Throws if the code is wrong/expired; marks it used if correct. */
  async verify(email: string, code: string) {
    const otp = await this.prisma.otpCode.findFirst({
      where: { email, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('This code is no longer valid. Please request a new one.');
    }
    if (otp.attempts >= MAX_ATTEMPTS) {
      throw new BadRequestException('Too many wrong attempts. Please request a new code.');
    }

    if (!this.matches(otp.codeHash, this.hash(email, code))) {
      const updated = await this.prisma.otpCode.update({
        where: { id: otp.id },
        data: { attempts: { increment: 1 } },
      });
      const left = MAX_ATTEMPTS - updated.attempts;
      throw new BadRequestException(
        left > 0 ? `Wrong code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Please request a new code.',
      );
    }

    // Mark used — the `consumedAt: null` condition stops the same code being used twice at the same moment.
    const { count } = await this.prisma.otpCode.updateMany({
      where: { id: otp.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count !== 1) throw new BadRequestException('This code has already been used. Please request a new one.');
  }

  private hash(email: string, code: string) {
    return createHmac('sha256', this.secret).update(`${email}:${code}`).digest('hex');
  }

  private matches(a: string, b: string) {
    const x = Buffer.from(a, 'hex');
    const y = Buffer.from(b, 'hex');
    return x.length === y.length && timingSafeEqual(x, y);
  }
}
