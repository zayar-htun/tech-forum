import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { advertiserApplicationEmail, advertiserApplicationReceivedEmail } from '../mail/templates';
import { User } from '../models';
import { NotificationsService } from '../notifications/notifications.service';
import { BUSINESS_TYPES, MONTHLY_BUDGETS } from './advertiser-options';
import { AdvertiserApplicationDto } from './advertisers.dto';

/** Same inbox as lawyer applications. Set SALES_EMAIL in .env to change it. */
const SALES_EMAIL = process.env.SALES_EMAIL ?? 'ajishstephen10@gmail.com';

@Injectable()
export class AdvertisersService {
  private readonly logger = new Logger('Advertisers');

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private notifications: NotificationsService,
  ) {}

  /** The logged-in user's advertiser account (null = never applied). */
  async me(userId: string) {
    const p = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    return p && this.view(p);
  }

  /**
   * Apply for an advertiser account. Saved as "pending"; the sales team gets an email
   * and calls the contact person to verify, then an admin approves it.
   */
  async apply(user: User, dto: AdvertiserApplicationDto) {
    const existing = await this.prisma.advertiserProfile.findUnique({ where: { userId: user.id } });
    if (existing?.status === 'pending') throw new ConflictException('Your application is already being reviewed. Our team will contact you soon.');
    if (existing?.status === 'approved') throw new ConflictException('Your advertiser account is already approved.');
    if (existing?.status === 'suspended') throw new ConflictException('Your advertiser account is suspended. Please contact us.');

    const data = {
      companyName: dto.companyName,
      businessType: dto.businessType,
      website: dto.website ?? null,
      tradeLicenseNumber: dto.tradeLicenseNumber,
      tradeLicenseAuthority: dto.tradeLicenseAuthority,
      contactName: dto.contactName,
      contactTitle: dto.contactTitle ?? null,
      contactPhone: dto.contactPhone,
      billingEmail: dto.billingEmail,
      billingAddress: dto.billingAddress ?? null,
      vatNumber: dto.vatNumber ?? null,
      monthlyBudget: dto.monthlyBudget ?? null,
      message: dto.message ?? null,
      status: 'pending' as const,
      rejectionReason: null,
      approvedById: null,
      approvedAt: null,
    };
    const profile = await this.prisma.advertiserProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });

    // Email the sales team + a confirmation to the applicant. The application is saved
    // either way, so an email problem only gets logged.
    try {
      await this.mail.send(advertiserApplicationEmail(SALES_EMAIL, this.emailRows(profile, user.email), user.id));
      await this.mail.send(advertiserApplicationReceivedEmail(user.email, dto.contactName, dto.companyName, dto.contactPhone));
    } catch (e) {
      this.logger.error(`Advertiser application saved for ${user.email} but email failed: ${(e as Error).message}`);
    }
    return this.view(profile);
  }

  // ---------- admin ----------

  async pending() {
    const rows = await this.prisma.advertiserProfile.findMany({
      where: { status: 'pending' },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { updatedAt: 'asc' },
    });
    return rows.map((p) => ({ ...this.view(p), user: p.user }));
  }

  /** Approve after the call: the user can now use the Ads Manager. */
  async approve(userId: string, adminId: string) {
    const p = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('No advertiser application for this user');
    const updated = await this.prisma.advertiserProfile.update({
      where: { userId },
      data: { status: 'approved', approvedById: adminId, approvedAt: new Date(), rejectionReason: null },
    });
    await this.notifications.notify({ userId, type: 'advertiser_approved', actorId: adminId });
    return this.view(updated);
  }

  async reject(userId: string, adminId: string, reason: string) {
    const p = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('No advertiser application for this user');
    const updated = await this.prisma.advertiserProfile.update({
      where: { userId },
      data: { status: 'rejected', rejectionReason: reason, approvedById: adminId, approvedAt: null },
    });
    await this.notifications.notify({ userId, type: 'advertiser_rejected', actorId: adminId, message: reason });
    return this.view(updated);
  }

  // ---------- helpers ----------

  private view(p: {
    id: string; userId: string; companyName: string; businessType: string; website: string | null;
    tradeLicenseNumber: string; tradeLicenseAuthority: string; contactName: string; contactTitle: string | null;
    contactPhone: string; billingEmail: string; billingAddress: string | null; vatNumber: string | null;
    monthlyBudget: string | null; message: string | null; status: string; rejectionReason: string | null;
    approvedAt: Date | null; balance: { toString(): string }; createdAt: Date; updatedAt: Date;
  }) {
    return {
      id: p.id,
      userId: p.userId,
      status: p.status,
      companyName: p.companyName,
      businessType: p.businessType,
      businessTypeLabel: BUSINESS_TYPES[p.businessType] ?? p.businessType,
      website: p.website,
      tradeLicenseNumber: p.tradeLicenseNumber,
      tradeLicenseAuthority: p.tradeLicenseAuthority,
      contactName: p.contactName,
      contactTitle: p.contactTitle,
      contactPhone: p.contactPhone,
      billingEmail: p.billingEmail,
      billingAddress: p.billingAddress,
      vatNumber: p.vatNumber,
      monthlyBudget: p.monthlyBudget,
      monthlyBudgetLabel: p.monthlyBudget ? MONTHLY_BUDGETS[p.monthlyBudget] : null,
      message: p.message,
      rejectionReason: p.rejectionReason,
      approvedAt: p.approvedAt,
      balance: Number(p.balance.toString()),
      appliedAt: p.updatedAt,
    };
  }

  private emailRows(p: Parameters<AdvertisersService['view']>[0], accountEmail: string): [string, string][] {
    const v = this.view(p);
    return [
      ['Company', v.companyName],
      ['Business type', v.businessTypeLabel],
      ['Website', v.website ?? '—'],
      ['Trade licence', `${v.tradeLicenseNumber} (${v.tradeLicenseAuthority})`],
      ['Contact person', `${v.contactName}${v.contactTitle ? `, ${v.contactTitle}` : ''}`],
      ['Phone', v.contactPhone],
      ['Account email', accountEmail],
      ['Billing email', v.billingEmail],
      ['Billing address', v.billingAddress ?? '—'],
      ['VAT TRN', v.vatNumber ?? '—'],
      ['Monthly budget', v.monthlyBudgetLabel ?? '—'],
      ['What they want to advertise', v.message ?? '—'],
    ];
  }
}