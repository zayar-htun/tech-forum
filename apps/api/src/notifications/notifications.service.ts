import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { authorSelect, toPublicUser } from '../database/public-user';
import { MailService } from '../mail/mail.service';
import { notificationEmail } from '../mail/templates';
import { NotificationType } from '../models';
import { ALWAYS_ON, NOTIFICATION_TYPES, REPLY_EMAIL_GAP_MINUTES } from './notification-types';

export interface NotifyInput {
  /** who receives it */
  userId: string;
  type: NotificationType;
  /** who did it (skipped when it's the same person as userId) */
  actorId?: string | null;
  questionId?: string | null;
  answerId?: string | null;
  campaignId?: string | null;
  message?: string | null;
}

/** What we load with each notification to write its sentence and link. */
const viewInclude = {
  actor: { select: authorSelect },
  question: { select: { id: true, title: true } },
  answer: { select: { id: true, questionId: true } },
  campaign: { select: { id: true, name: true } },
} satisfies Prisma.NotificationInclude;
type NotificationWithRefs = Prisma.NotificationGetPayload<{ include: typeof viewInclude }>;

const PAGE_SIZE = 20;
const WEB = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
/** Ads notifications link to the separate Ads Manager app. */
const ADS = (process.env.ADS_ORIGIN ?? 'http://localhost:3001').replace(/\/$/, '');

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(private prisma: PrismaService, private mail: MailService) {}

  /**
   * Create a notification (and email it if the user wants that).
   * Never throws: a notification problem must not break the action that caused it.
   */
  async notify(input: NotifyInput) {
    try {
      if (input.actorId && input.actorId === input.userId) return; // don't notify people about their own actions
      const prefs = await this.settingFor(input.userId, input.type);

      let row: NotificationWithRefs | null = null;
      if (prefs.inApp) {
        row = input.type === 'like' ? await this.upsertLike(input) : await this.create(input);
      }
      if (prefs.email && (await this.shouldEmail(input))) {
        row ??= await this.create(input, true); // keep a record so emails aren't repeated
        this.sendEmail(row).catch((e) => this.logger.error(`Email for notification ${row!.id} failed: ${(e as Error).message}`));
      }
    } catch (e) {
      this.logger.error(`Could not create ${input.type} notification: ${(e as Error).message}`);
    }
  }

  // ---------- reading ----------

  async list(userId: string, opts: { before?: string; unreadOnly?: boolean }) {
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        ...(opts.unreadOnly && { readAt: null }),
        ...(opts.before && { updatedAt: { lt: new Date(opts.before) } }),
      },
      include: viewInclude,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE + 1,
    });
    const hasMore = rows.length > PAGE_SIZE;
    const items = rows.slice(0, PAGE_SIZE).map((n) => this.view(n));
    return { items, nextBefore: hasMore ? items[items.length - 1].updatedAt : null };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } }).then((count) => ({ count }));
  }

  /** Mark some (ids) or all notifications as read. */
  async markRead(userId: string, ids?: string[]) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids && { id: { in: ids } }) },
      data: { readAt: new Date() },
    });
    return { updated: count };
  }

  // ---------- settings ----------

  /** Settings the user can see: advertiser options only for approved advertisers. */
  async settings(userId: string) {
    const [saved, adv] = await Promise.all([
      this.prisma.notificationSetting.findMany({ where: { userId } }),
      this.prisma.advertiserProfile.findUnique({ where: { userId }, select: { status: true } }),
    ]);
    const isAdvertiser = adv?.status === 'approved';
    return (Object.keys(NOTIFICATION_TYPES) as NotificationType[])
      .filter((type) => NOTIFICATION_TYPES[type].audience !== 'advertiser' || isAdvertiser)
      .map((type) => {
      const def = NOTIFICATION_TYPES[type];
      const s = saved.find((x) => x.type === type);
      return {
        type,
        label: def.label,
        audience: def.audience,
        locked: ALWAYS_ON.includes(type),
        inApp: s?.inApp ?? def.inApp,
        email: s?.email ?? def.email,
      };
    });
  }

  async updateSetting(userId: string, type: NotificationType, change: { inApp?: boolean; email?: boolean }) {
    const current = (await this.settings(userId)).find((s) => s.type === type);
    if (!current) throw new BadRequestException('This setting is not available for your account');
    if (current.locked) return current; // account notices can't be switched off
    const next = { inApp: change.inApp ?? current.inApp, email: change.email ?? current.email };
    await this.prisma.notificationSetting.upsert({
      where: { userId_type: { userId, type } },
      create: { userId, type, ...next },
      update: next,
    });
    return { ...current, ...next };
  }

  // ---------- helpers ----------

  private async settingFor(userId: string, type: NotificationType) {
    const def = NOTIFICATION_TYPES[type];
    if (ALWAYS_ON.includes(type)) return { inApp: true, email: def.email };
    const s = await this.prisma.notificationSetting.findUnique({ where: { userId_type: { userId, type } } });
    return { inApp: s?.inApp ?? def.inApp, email: s?.email ?? def.email };
  }

  private create(input: NotifyInput, read = false) {
    return this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        actorId: input.actorId ?? null,
        questionId: input.questionId ?? null,
        answerId: input.answerId ?? null,
        campaignId: input.campaignId ?? null,
        message: input.message ?? null,
        ...(read && { readAt: new Date() }),
      },
      include: viewInclude,
    });
  }

  /** Likes are grouped: one unread notice per post, counting up ("Sara and 2 others…"). */
  private async upsertLike(input: NotifyInput) {
    const existing = await this.prisma.notification.findFirst({
      where: {
        userId: input.userId,
        type: 'like',
        readAt: null,
        questionId: input.questionId ?? null,
        answerId: input.answerId ?? null,
      },
    });
    if (!existing) return this.create(input);
    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { count: { increment: 1 }, actorId: input.actorId ?? null },
      include: viewInclude,
    });
  }

  /** Avoid flooding inboxes: at most one reply email per question every 30 minutes. */
  private async shouldEmail(input: NotifyInput) {
    if (input.type !== 'new_reply') return true;
    const recent = await this.prisma.notification.findFirst({
      where: {
        userId: input.userId,
        type: 'new_reply',
        questionId: input.questionId ?? null,
        emailedAt: { gt: new Date(Date.now() - REPLY_EMAIL_GAP_MINUTES * 60_000) },
      },
    });
    return !recent;
  }

  private async sendEmail(n: NotificationWithRefs) {
    const user = await this.prisma.user.findUnique({ where: { id: n.userId }, select: { email: true, name: true, status: true } });
    if (!user || user.status !== 'active') return;
    const v = this.view(n);
    const link = v.link.startsWith('http') ? v.link : WEB + v.link;
    await this.mail.send(notificationEmail(user.email, v.text, link, `${WEB}/notifications`));
    await this.prisma.notification.update({ where: { id: n.id }, data: { emailedAt: new Date() } });
  }

  /** The sentence and link shown to the user. */
  private view(n: NotificationWithRefs) {
    const actor = toPublicUser(n.actor);
    const who = actor?.name ?? 'Someone';
    const title = n.question ? `“${n.question.title}”` : '';
    const others = n.count > 1 ? ` and ${n.count - 1} ${n.count === 2 ? 'other' : 'others'}` : '';
    const questionLink = n.question ? `/questions/${n.question.id}${n.answer ? `#answer-${n.answer.id}` : ''}` : '/';

    const byType: Record<NotificationType, [string, string]> = {
      new_answer: [`${who} answered your question ${title}`, questionLink],
      new_reply: [`${who} replied to you on ${title}`, questionLink],
      best_answer: [`Your answer on ${title} was marked as the best answer`, questionLink],
      like: [`${who}${others} liked your ${n.answer ? 'answer' : 'question'} ${title}`, questionLink],
      lawyer_approved: ['Your Verified Lawyer badge was approved. It now shows on all your answers.', '/profile'],
      lawyer_rejected: [`Your lawyer application wasn't approved${n.message ? `: ${n.message}` : '.'}`, '/profile'],
      campaign_approved: [`Your ad campaign “${n.campaign?.name ?? ''}” is approved and will run on schedule`, `${ADS}/campaigns/${n.campaign?.id ?? ''}`],
      campaign_rejected: [`Your ad campaign “${n.campaign?.name ?? ''}” wasn't approved${n.message ? `: ${n.message}` : '.'} Edit it and submit again.`, `${ADS}/campaigns/${n.campaign?.id ?? ''}`],
      low_balance: [`Your ad balance is low${n.message ? ` (${n.message})` : ''}. Top up to keep your ads running.`, `${ADS}/billing`],
      payment_received: [`Payment received${n.message ? `: ${n.message}` : ''}. Thank you!`, `${ADS}/billing`],
      advertiser_approved: ['Your advertiser account is approved. You can now create ads in the Ads Manager.', `${ADS}/`],
      advertiser_rejected: [`Your advertiser application wasn't approved${n.message ? `: ${n.message}` : '.'}`, `${ADS}/`],
      plan_started: [`Your ${n.message ?? ''} plan is active. Your approved ads are now running.`, `${ADS}/plans`],
      plan_payment_failed: [`We couldn't renew your ${n.message ?? ''} plan, so your ads are paused. Update your card to restart them.`, `${ADS}/billing`],
      plan_ended: [`Your ${n.message ?? ''} plan has ended and your ads stopped. Choose a plan to run them again.`, `${ADS}/plans`],
    };
    const [text, link] = byType[n.type];

    return {
      id: n.id,
      type: n.type,
      text: text.replace(/\s+/g, ' ').trim(),
      link,
      actor,
      count: n.count,
      read: !!n.readAt,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    };
  }
}
