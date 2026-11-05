import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { toPublicUser } from '../database/public-user';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { lawyerApplicationEmail, lawyerApplicationReceivedEmail } from '../mail/templates';
import { User } from '../models';
import { LawyerApplicationDto, UpdateProfileDto } from './users.dto';

/** Where new lawyer applications are emailed. Set SALES_EMAIL in .env to change it. */
/** Cropped profile photos are ~30–100 KB; this only blocks un-cropped originals. */
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

const SALES_EMAIL = process.env.SALES_EMAIL ?? 'ajishstephen10@gmail.com';

@Injectable()
export class UsersService {
  private readonly logger = new Logger('Users');

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private notifications: NotificationsService,
    private storage: StorageService,
  ) {}

  // ---------- profile photo ----------

  /**
   * Use an uploaded image as the profile photo. The website crops it to a
   * small square before uploading, so the file is tiny.
   */
  async setAvatar(user: User, key: string) {
    if (!key.startsWith(`media/${user.id}/`)) throw new BadRequestException('You can only use a photo you uploaded');
    const file = await this.storage.inspect(key);
    if (!file) throw new BadRequestException('The photo did not finish uploading. Please try again.');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.contentType)) {
      throw new BadRequestException('Use a JPG, PNG or WebP photo');
    }
    if (file.size > AVATAR_MAX_BYTES) throw new BadRequestException('This photo is too big. The limit is 2 MB.');

    await this.prisma.user.update({ where: { id: user.id }, data: { avatarKey: key, avatarUrl: this.storage.publicUrl(key) } });
    return this.me(user.id);
  }

  /** Remove the photo (uploaded or from Google); initials are shown instead. */
  async removeAvatar(user: User) {
    await this.prisma.user.update({ where: { id: user.id }, data: { avatarKey: null, avatarUrl: null } });
    return this.me(user.id);
  }

  /** Everything the profile page needs about the logged-in user. */
  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { lawyerProfile: true } });
    if (!user) throw new NotFoundException('Account not found');
    const p = user.lawyerProfile;
    return {
      ...toPublicUser(user),
      email: user.email,
      phone: user.phone,
      city: user.city,
      createdAt: user.createdAt,
      signInWithGoogle: !!user.googleId,
      lawyer: p && {
        status: p.verificationStatus,
        licenseNumber: p.licenseNumber,
        licenseAuthority: p.licenseAuthority,
        firmName: p.firmName,
        yearsExperience: p.yearsExperience,
        practiceAreas: p.practiceAreas,
        appliedAt: p.createdAt,
        updatedAt: p.updatedAt,
        rejectionReason: p.rejectionReason,
      },
    };
  }

  async update(user: User, dto: UpdateProfileDto) {
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.phone !== undefined && { phone: dto.phone || null, phoneVerified: false }),
          ...(dto.city !== undefined && { city: dto.city || null }),
        },
      });
    } catch (e) {
      throw this.phoneTaken(e);
    }
    return this.me(user.id);
  }

  /**
   * Apply for the Verified Lawyer badge.
   * Saves the details as "pending" and emails the sales team, who call the applicant.
   * An admin then approves it (PATCH /users/:id/verify).
   */
  async applyAsLawyer(user: User, dto: LawyerApplicationDto) {
    const existing = await this.prisma.lawyerProfile.findUnique({ where: { userId: user.id } });
    if (existing?.verificationStatus === 'pending') {
      throw new ConflictException('Your application is already being reviewed. Our team will call you soon.');
    }
    if (existing?.verificationStatus === 'approved') {
      throw new ConflictException('You already have the Verified Lawyer badge.');
    }

    const known = await this.prisma.category.findMany({ where: { slug: { in: dto.practiceAreas } }, select: { slug: true, name: true } });
    if (known.length !== new Set(dto.practiceAreas).size) throw new BadRequestException('Unknown practice area');

    const details = {
      licenseNumber: dto.licenseNumber,
      licenseAuthority: dto.licenseAuthority,
      firmName: dto.firmName || null,
      yearsExperience: dto.yearsExperience ?? null,
      practiceAreas: known.map((c) => c.slug),
      verificationStatus: 'pending' as const,
      rejectionReason: null,
      verifiedAt: null,
      verifiedById: null,
    };

    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          phone: dto.phone,
          lawyerProfile: { upsert: { create: details, update: details } },
        },
      });
    } catch (e) {
      throw this.phoneTaken(e);
    }

    const application = {
      name: user.name,
      email: user.email,
      phone: dto.phone,
      licenseNumber: dto.licenseNumber,
      licenseAuthority: dto.licenseAuthority,
      firmName: dto.firmName,
      yearsExperience: dto.yearsExperience,
      practiceAreas: known.map((c) => c.name),
      message: dto.message,
      userId: user.id,
    };

    // Email the sales team. The application is already saved, so a failed email
    // shouldn't block the user — it's logged and the admin list still shows it.
    try {
      await this.mail.send(lawyerApplicationEmail(SALES_EMAIL, application));
      await this.mail.send(lawyerApplicationReceivedEmail(user.email, user.name, dto.phone));
    } catch (e) {
      this.logger.error(`Lawyer application saved for ${user.email} but email failed: ${(e as Error).message}`);
    }

    return this.me(user.id);
  }

  // ---------- admin ----------

  async pendingLawyers() {
    const users = await this.prisma.user.findMany({
      where: { lawyerProfile: { verificationStatus: 'pending' } },
      include: { lawyerProfile: true },
      orderBy: { updatedAt: 'asc' },
    });
    return users.map((u) => ({
      ...toPublicUser(u),
      email: u.email,
      phone: u.phone,
      profile: u.lawyerProfile,
    }));
  }

  /** Approve after the call: user becomes a lawyer and gets the badge. */
  async approve(userId: string, adminId: string) {
    const profile = await this.prisma.lawyerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('No lawyer application for this user');
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        role: 'lawyer',
        lawyerProfile: {
          update: { verificationStatus: 'approved', verifiedAt: new Date(), verifiedById: adminId, rejectionReason: null },
        },
      },
      include: { lawyerProfile: true },
    });
    await this.notifications.notify({ userId, type: 'lawyer_approved', actorId: adminId });
    return toPublicUser(user);
  }

  async reject(userId: string, adminId: string, reason: string) {
    const profile = await this.prisma.lawyerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('No lawyer application for this user');
    await this.prisma.lawyerProfile.update({
      where: { userId },
      data: { verificationStatus: 'rejected', rejectionReason: reason, verifiedById: adminId, verifiedAt: null },
    });
    await this.notifications.notify({ userId, type: 'lawyer_rejected', actorId: adminId, message: reason });
    return { rejected: true };
  }

  private phoneTaken(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return new ConflictException('This phone number is already used by another account');
    }
    return e;
  }
}
