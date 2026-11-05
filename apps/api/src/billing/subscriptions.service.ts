import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type Stripe from 'stripe';
import { PrismaService } from '../database/prisma.service';
import { AdPlan, AdvertiserProfile, AdvertiserSubscription, Invoice } from '../models';
import { NotificationsService } from '../notifications/notifications.service';
import { CardsService, ChargeResult } from './cards.service';
import { InvoicesService, round2, shortDay } from './invoices.service';
import { billingMode, LIVE_STATUSES, PlansService } from './plans.service';

/** Ads that count towards a plan's limit: waiting for review or running */
const COUNTED: ('pending_review' | 'active')[] = ['pending_review', 'active'];
/** After a failed renewal, try again after 2, 3 and 2 more days (days 2, 5, 7), then end the plan */
const RETRY_DAYS = [2, 3, 2];
const DAY = 86_400_000;

type SubWithPlan = AdvertiserSubscription & { plan: AdPlan };
type InvoiceMeta = { planId?: string; sponsorTopic?: string | null; fromPlanId?: string };

/** Same day next month (31 Jan → 28/29 Feb), same time */
export function addMonths(d: Date, n = 1) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + n);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

/** What the page gets back after asking to pay */
export type PayOutcome =
  | { result: 'paid' }
  | { result: 'requires_action'; clientSecret: string; invoiceId: string }
  | { result: 'scheduled' } // downgrade: starts at the next renewal
  | { result: 'switched' }; // no payment needed

/**
 * Monthly ad plans, run by LegalForum's own backend. Stripe only charges the saved card.
 *
 *   subscribe → invoice (unpaid) → charge the card on the page (3-D Secure if the bank asks)
 *             → paid: invoice numbered + emailed, plan active for one month
 *   renewals  → runDue() (every 15 minutes, RenewalJob): on the renewal date charge the card
 *             → failed: "past_due", ads paused, retried on days 2, 5 and 7, then the plan ends
 *   upgrade   → pay the difference for the rest of the month now; downgrade → at the next renewal
 *   cancel    → ads run until the end of the paid month
 */
@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger('Subscriptions');

  constructor(
    private prisma: PrismaService,
    private plans: PlansService,
    private cards: CardsService,
    private invoices: InvoicesService,
    private notifications: NotificationsService,
  ) {}

  // ---------- for other parts of the app ----------

  /** The plan this advertiser can use right now, or null (no plan, unpaid, or ended). */
  async activePlan(advertiserId: string): Promise<SubWithPlan | null> {
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId }, include: { plan: true } });
    if (!sub || sub.status !== 'active') return null;
    if (sub.currentPeriodEnd && sub.currentPeriodEnd < new Date()) return null;
    return sub;
  }

  /** Campaigns waiting for review or running (what plan limits count) */
  countLiveAds(advertiserId: string, exceptCampaignId?: string) {
    return this.prisma.adCampaign.count({
      where: { advertiserId, status: { in: COUNTED }, ...(exceptCampaignId ? { id: { not: exceptCampaignId } } : {}) },
    });
  }

  async approvedAdvertiser(userId: string): Promise<AdvertiserProfile> {
    const adv = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    if (!adv || adv.status !== 'approved') throw new ForbiddenException('Your advertiser account is not approved yet');
    return adv;
  }

  // ---------- Ads Manager ----------

  async mine(userId: string) {
    const adv = await this.approvedAdvertiser(userId);
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId: adv.id }, include: { plan: true } });
    const pending = sub?.pendingPlanId ? await this.prisma.adPlan.findUnique({ where: { id: sub.pendingPlanId } }) : null;
    const unpaid = sub?.status === 'past_due' ? await this.openRenewal(sub.id) : null;
    return {
      mode: billingMode(),
      card: adv.defaultCardLabel,
      subscription:
        sub && sub.status !== 'incomplete'
          ? {
              id: sub.id,
              status: sub.status,
              plan: this.plans.view(sub.plan),
              currentPeriodStart: sub.currentPeriodStart,
              currentPeriodEnd: sub.currentPeriodEnd,
              cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
              pendingPlan: pending ? this.plans.view(pending) : null,
              sponsorTopic: sub.sponsorTopic,
              failedAttempts: sub.failedAttempts,
              nextRetryAt: sub.nextRetryAt,
              amountDue: unpaid ? Number(unpaid.total) : null,
              canceledAt: sub.canceledAt,
              usable: sub.status === 'active' && (!sub.currentPeriodEnd || sub.currentPeriodEnd > new Date()),
            }
          : null,
      liveAds: await this.countLiveAds(adv.id),
    };
  }

  /** Start a plan: charges the saved card now (on the page). */
  async subscribe(userId: string, planSlug: string, sponsorTopic?: string): Promise<PayOutcome> {
    this.requirePlansMode();
    const adv = await this.approvedAdvertiser(userId);
    const existing = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId: adv.id } });
    if (existing && (LIVE_STATUSES as readonly string[]).includes(existing.status)) throw new ConflictException('You already have a plan. Change it instead.');
    if (!adv.defaultPaymentMethodId) throw new BadRequestException('Add a card first.');
    const plan = await this.plans.bySlug(planSlug);
    const topic = await this.checkSponsorTopic(plan, sponsorTopic, adv.id);

    // an earlier attempt left waiting (e.g. 3-D Secure closed) is dropped
    await this.prisma.invoice.updateMany({ where: { advertiserId: adv.id, status: 'open', reason: 'plan_start' }, data: { status: 'void', voidedAt: new Date() } });

    const start = new Date();
    const end = addMonths(start);
    const inv = await this.invoices.createOpen(adv, {
      reason: 'plan_start',
      periodStart: start,
      periodEnd: end,
      lines: [{ description: `${plan.name} ad plan${topic ? ` (sponsor: ${await this.topicName(topic)})` : ''}, ${shortDay(start)} – ${shortDay(end)}`, unitAed: Number(plan.priceAed) }],
      meta: { planId: plan.id, sponsorTopic: topic },
    });
    return this.pay(adv, inv, 'on_session');
  }

  /** After 3-D Secure on the page: finish the payment. */
  async confirmPayment(userId: string, invoiceId: string): Promise<PayOutcome> {
    const adv = await this.approvedAdvertiser(userId);
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv || inv.advertiserId !== adv.id) throw new NotFoundException('Invoice not found');
    if (inv.status === 'paid') return { result: 'paid' };
    if (inv.status !== 'open' || !inv.stripePaymentIntentId) throw new ConflictException('This payment is no longer open');
    const r = await this.cards.retrieve(inv.stripePaymentIntentId);
    return this.handle(adv, inv, r);
  }

  /** Upgrade now (pay the difference for the rest of the month) or downgrade at the next renewal. */
  async change(userId: string, planSlug: string, sponsorTopic?: string): Promise<PayOutcome> {
    this.requirePlansMode();
    const adv = await this.approvedAdvertiser(userId);
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId: adv.id }, include: { plan: true } });
    if (!sub || sub.status !== 'active') throw new ConflictException(sub?.status === 'past_due' ? 'Pay the open invoice first.' : "You don't have a plan to change.");
    const plan = await this.plans.bySlug(planSlug);

    // same plan → just cancel a planned downgrade
    if (plan.id === sub.planId) {
      if (!sub.pendingPlanId) throw new ConflictException('You are already on this plan');
      await this.prisma.advertiserSubscription.update({ where: { id: sub.id }, data: { pendingPlanId: null } });
      return { result: 'switched' };
    }
    const topic = await this.checkSponsorTopic(plan, sponsorTopic ?? (plan.exclusiveTopic ? sub.sponsorTopic ?? undefined : undefined), adv.id);
    const live = await this.countLiveAds(adv.id);
    if (plan.maxActiveAds != null && live > plan.maxActiveAds) {
      throw new ConflictException(`${plan.name} allows ${plan.maxActiveAds} live ads and you have ${live}. Pause or delete ${live - plan.maxActiveAds} first.`);
    }

    const oldPrice = Number(sub.plan.priceAed);
    const newPrice = Number(plan.priceAed);

    // cheaper plan (and not a sponsorship): from the next renewal, nothing to pay now
    if (newPrice < oldPrice && !plan.exclusiveTopic) {
      await this.prisma.advertiserSubscription.update({ where: { id: sub.id }, data: { pendingPlanId: plan.id, cancelAtPeriodEnd: false } });
      return { result: 'scheduled' };
    }

    // more expensive: pay the difference for the days left in this month
    const start = sub.currentPeriodStart ?? new Date();
    const end = sub.currentPeriodEnd ?? addMonths(start);
    const now = new Date();
    const share = Math.min(1, Math.max(0, (end.getTime() - now.getTime()) / (end.getTime() - start.getTime())));
    const due = round2((newPrice - oldPrice) * share);
    if (due < 1) {
      await this.switchPlan(sub.id, plan, topic);
      return { result: 'switched' };
    }
    const inv = await this.invoices.createOpen(adv, {
      reason: 'upgrade',
      subscriptionId: sub.id,
      periodStart: now,
      periodEnd: end,
      lines: [{ description: `Upgrade from ${sub.plan.name} to ${plan.name} plan, ${shortDay(now)} – ${shortDay(end)} (prorated)`, unitAed: due }],
      meta: { planId: plan.id, sponsorTopic: topic, fromPlanId: sub.planId },
    });
    return this.pay(adv, inv, 'on_session');
  }

  /** Cancel at the end of the paid month (ads keep running until then), or undo that. */
  async setCancel(userId: string, cancel: boolean) {
    const adv = await this.approvedAdvertiser(userId);
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId: adv.id } });
    if (!sub || sub.status !== 'active') throw new ConflictException("You don't have an active plan");
    await this.prisma.advertiserSubscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: cancel, cancelReason: cancel ? 'Cancelled by the advertiser' : null, ...(cancel ? { pendingPlanId: null } : {}) },
    });
    return this.mine(userId);
  }

  /** Past due: pay the open renewal now with the default card (on the page, 3-D Secure possible). */
  async payNow(userId: string): Promise<PayOutcome> {
    const adv = await this.approvedAdvertiser(userId);
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { advertiserId: adv.id }, include: { plan: true } });
    if (!sub || sub.status !== 'past_due') throw new ConflictException('Nothing to pay right now');
    const inv = (await this.openRenewal(sub.id)) ?? (await this.renewalInvoice(adv, sub));
    return this.pay(adv, inv, 'on_session');
  }

  // ---------- renewals (RenewalJob calls this) ----------

  /** Everything due now: plans ending, renewals, and retries of failed renewals. */
  async runDue() {
    const now = new Date();
    const out = { ended: 0, renewed: 0, failed: 0, canceled: 0 };

    // 1. cancelled plans whose paid month is over
    const ending = await this.prisma.advertiserSubscription.findMany({
      where: { status: 'active', cancelAtPeriodEnd: true, currentPeriodEnd: { lte: now } },
      include: { plan: true, advertiser: true },
    });
    for (const s of ending) {
      await this.end(s, s.cancelReason ?? 'Cancelled by the advertiser');
      out.ended++;
    }

    // 2. renewals due
    const due = await this.prisma.advertiserSubscription.findMany({
      where: { status: 'active', cancelAtPeriodEnd: false, currentPeriodEnd: { lte: now } },
      include: { plan: true, advertiser: true },
    });
    for (const s of due) {
      const ok = await this.renew(s);
      if (ok) out.renewed++;
      else out.failed++;
    }

    // 3. retries of failed renewals
    const retries = await this.prisma.advertiserSubscription.findMany({
      where: { status: 'past_due', nextRetryAt: { lte: now } },
      include: { plan: true, advertiser: true },
    });
    for (const s of retries) {
      const r = await this.retry(s);
      if (r === 'paid') out.renewed++;
      else if (r === 'canceled') out.canceled++;
      else out.failed++;
    }
    if (out.ended + out.renewed + out.failed + out.canceled > 0) this.logger.log(`Renewals: ${JSON.stringify(out)}`);
    return out;
  }

  // ---------- Stripe webhook ----------

  /** payment_intent.succeeded: the safety net if the page closed before confirming */
  async onPaymentSucceeded(pi: Stripe.PaymentIntent) {
    const invoiceId = pi.metadata?.invoiceId;
    if (!invoiceId) return;
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv || inv.status !== 'open') return;
    const r = await this.cards.retrieve(pi.id);
    if (r.status === 'succeeded') await this.finalize(inv, r);
  }

  // ---------- admin ----------

  async adminList(status?: string) {
    const rows = await this.prisma.advertiserSubscription.findMany({
      where: { status: status ? (status as AdvertiserSubscription['status']) : { not: 'incomplete' } },
      include: { plan: true, advertiser: { select: { id: true, companyName: true, billingEmail: true, defaultCardLabel: true } } },
      orderBy: [{ status: 'asc' }, { currentPeriodEnd: 'asc' }],
    });
    const pendingIds = rows.map((r) => r.pendingPlanId).filter(Boolean) as string[];
    const pending = pendingIds.length ? await this.prisma.adPlan.findMany({ where: { id: { in: pendingIds } } }) : [];
    const live = await this.prisma.adCampaign.groupBy({
      by: ['advertiserId'],
      where: { advertiserId: { in: rows.map((r) => r.advertiserId) }, status: { in: COUNTED } },
      _count: true,
    });
    return rows.map((r) => ({
      id: r.id,
      company: r.advertiser.companyName,
      billingEmail: r.advertiser.billingEmail,
      card: r.advertiser.defaultCardLabel,
      plan: r.plan.name,
      planSlug: r.plan.slug,
      priceAed: Number(r.plan.priceAed),
      status: r.status,
      currentPeriodStart: r.currentPeriodStart,
      currentPeriodEnd: r.currentPeriodEnd,
      cancelAtPeriodEnd: r.cancelAtPeriodEnd,
      pendingPlan: pending.find((p) => p.id === r.pendingPlanId)?.name ?? null,
      sponsorTopic: r.sponsorTopic,
      failedAttempts: r.failedAttempts,
      nextRetryAt: r.nextRetryAt,
      canceledAt: r.canceledAt,
      cancelReason: r.cancelReason,
      liveAds: live.find((l) => l.advertiserId === r.advertiserId)?._count ?? 0,
      maxAds: r.plan.maxActiveAds,
    }));
  }

  async adminCancel(id: string, when: 'now' | 'period_end', reason: string) {
    const sub = await this.subForAdmin(id);
    if (!(LIVE_STATUSES as readonly string[]).includes(sub.status)) throw new ConflictException('This plan is not running');
    if (when === 'now') await this.end(sub, reason);
    else await this.prisma.advertiserSubscription.update({ where: { id }, data: { cancelAtPeriodEnd: true, cancelReason: reason, pendingPlanId: null } });
    return { ok: true };
  }

  async adminResume(id: string) {
    const sub = await this.subForAdmin(id);
    if (sub.status !== 'active' || !sub.cancelAtPeriodEnd) throw new ConflictException('This plan is not set to end');
    await this.prisma.advertiserSubscription.update({ where: { id }, data: { cancelAtPeriodEnd: false, cancelReason: null } });
    return { ok: true };
  }

  /** Free extra days (goodwill, outage…): moves the renewal date. */
  async adminExtend(id: string, days: number) {
    const sub = await this.subForAdmin(id);
    if (sub.status !== 'active' || !sub.currentPeriodEnd) throw new ConflictException('Only a running plan can be extended');
    await this.prisma.advertiserSubscription.update({ where: { id }, data: { currentPeriodEnd: new Date(sub.currentPeriodEnd.getTime() + days * DAY) } });
    return { ok: true };
  }

  /** Change the plan straight away, without charging (admin decision). */
  async adminChangePlan(id: string, planSlug: string, sponsorTopic?: string) {
    const sub = await this.subForAdmin(id);
    if (!(LIVE_STATUSES as readonly string[]).includes(sub.status)) throw new ConflictException('This plan is not running');
    const plan = await this.plans.bySlug(planSlug);
    const topic = await this.checkSponsorTopic(plan, sponsorTopic ?? sub.sponsorTopic ?? undefined, sub.advertiserId);
    await this.switchPlan(id, plan, topic);
    return { ok: true };
  }

  /** Try the open renewal again now with the saved card. */
  async adminRetry(id: string) {
    const sub = await this.subForAdmin(id);
    if (sub.status !== 'past_due') throw new ConflictException('There is no failed payment to retry');
    return { result: await this.retry(sub) };
  }

  /** Credit note for a paid invoice, optionally refunding the card and ending the plan. */
  async adminCredit(invoiceId: string, reason: string, refund: boolean, cancelPlan: boolean) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv || inv.type !== 'invoice') throw new NotFoundException('Invoice not found');
    if (inv.status !== 'paid') throw new ConflictException('Only a paid invoice can be credited');
    let refundId: string | null = null;
    if (refund) {
      if (!inv.stripePaymentIntentId) throw new ConflictException('This invoice was not paid by card, so it cannot be refunded here');
      refundId = await this.cards.refund(inv.stripePaymentIntentId, inv.number);
    }
    const cn = await this.invoices.creditNote(inv.id, reason, refundId);
    if (cancelPlan && inv.subscriptionId) {
      const sub = await this.prisma.advertiserSubscription.findUnique({ where: { id: inv.subscriptionId }, include: { plan: true, advertiser: true } });
      if (sub && (LIVE_STATUSES as readonly string[]).includes(sub.status)) await this.end(sub, `Cancelled by admin (credit note ${cn.number})`);
    }
    return { number: cn.number };
  }

  // ---------- the engine ----------

  /** Charge an invoice and react to the outcome. */
  private async pay(adv: AdvertiserProfile, inv: Invoice, mode: 'on_session' | 'off_session'): Promise<PayOutcome> {
    const r = await this.cards.charge(adv, inv, mode);
    return this.handle(adv, inv, r);
  }

  private async handle(adv: AdvertiserProfile, inv: Invoice, r: ChargeResult): Promise<PayOutcome> {
    if (r.status === 'succeeded') {
      await this.finalize(inv, r);
      return { result: 'paid' };
    }
    if (r.status === 'requires_action') {
      await this.prisma.invoice.update({ where: { id: inv.id }, data: { stripePaymentIntentId: r.paymentIntentId } });
      return { result: 'requires_action', clientSecret: r.clientSecret, invoiceId: inv.id };
    }
    await this.invoices.markFailed(inv.id, r.message);
    // a new plan or an upgrade that wasn't paid is simply dropped; a renewal stays open (past due)
    if (inv.reason === 'plan_start' || inv.reason === 'upgrade') await this.invoices.void(inv.id, r.message);
    throw new HttpException(r.message, HttpStatus.PAYMENT_REQUIRED);
  }

  /** Paid: number + email the invoice, then do what it was for. Runs once per invoice. */
  private async finalize(inv: Invoice, r: { paymentIntentId: string; paidWith: string | null }) {
    const { fresh, inv: paid } = await this.invoices.markPaid(inv.id, r);
    if (fresh) await this.apply(paid);
  }

  private async apply(inv: Invoice) {
    const meta = (inv.meta ?? {}) as InvoiceMeta;
    const adv = await this.prisma.advertiserProfile.findUniqueOrThrow({ where: { id: inv.advertiserId } });

    if (inv.reason === 'plan_start') {
      const plan = await this.prisma.adPlan.findUniqueOrThrow({ where: { id: meta.planId! } });
      const data = {
        planId: plan.id,
        status: 'active' as const,
        currentPeriodStart: inv.periodStart,
        currentPeriodEnd: inv.periodEnd,
        sponsorTopic: meta.sponsorTopic ?? null,
        cancelAtPeriodEnd: false,
        pendingPlanId: null,
        failedAttempts: 0,
        nextRetryAt: null,
        canceledAt: null,
        cancelReason: null,
      };
      const sub = await this.prisma.advertiserSubscription.upsert({ where: { advertiserId: adv.id }, create: { advertiserId: adv.id, ...data }, update: data });
      await this.prisma.invoice.update({ where: { id: inv.id }, data: { subscriptionId: sub.id } });
      await this.notifications.notify({ userId: adv.userId, type: 'plan_started', message: plan.name });
      return;
    }

    if (!inv.subscriptionId) return;
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { id: inv.subscriptionId }, include: { plan: true } });
    if (!sub) return;

    if (inv.reason === 'renewal') {
      const plan = meta.planId ? await this.prisma.adPlan.findUnique({ where: { id: meta.planId } }) : sub.plan;
      const wasLate = sub.status === 'past_due';
      await this.prisma.advertiserSubscription.update({
        where: { id: sub.id },
        data: {
          status: 'active',
          planId: plan?.id ?? sub.planId,
          sponsorTopic: plan?.exclusiveTopic ? sub.sponsorTopic : null,
          pendingPlanId: null,
          currentPeriodStart: inv.periodStart,
          currentPeriodEnd: inv.periodEnd,
          failedAttempts: 0,
          nextRetryAt: null,
        },
      });
      if (plan && plan.id !== sub.planId) await this.pauseExtras(adv.id, plan.maxActiveAds);
      await this.notifications.notify({
        userId: adv.userId,
        type: 'payment_received',
        message: `${plan?.name ?? sub.plan.name} plan renewed (${inv.number})${wasLate ? '. Your ads are running again' : ''}`,
      });
      return;
    }

    if (inv.reason === 'upgrade' && meta.planId) {
      const plan = await this.prisma.adPlan.findUniqueOrThrow({ where: { id: meta.planId } });
      await this.switchPlan(sub.id, plan, meta.sponsorTopic ?? null);
    }
  }

  /** Renewal date reached: charge for the next month. Returns true if paid. */
  private async renew(sub: SubWithPlan & { advertiser: AdvertiserProfile }) {
    const inv = (await this.openRenewal(sub.id)) ?? (await this.renewalInvoice(sub.advertiser, sub));
    try {
      await this.pay(sub.advertiser, inv, 'off_session');
      return true;
    } catch (e) {
      const message = e instanceof HttpException ? (e.message as string) : 'Payment service error';
      await this.prisma.advertiserSubscription.update({
        where: { id: sub.id },
        data: { status: 'past_due', failedAttempts: 1, nextRetryAt: new Date(Date.now() + RETRY_DAYS[0] * DAY) },
      });
      await this.notifications.notify({ userId: sub.advertiser.userId, type: 'plan_payment_failed', message: sub.plan.name });
      this.logger.warn(`Renewal failed for ${sub.advertiser.companyName}: ${message}`);
      return false;
    }
  }

  /** A failed renewal tried again. After the last retry the plan ends. */
  private async retry(sub: SubWithPlan & { advertiser: AdvertiserProfile }): Promise<'paid' | 'failed' | 'canceled'> {
    const inv = (await this.openRenewal(sub.id)) ?? (await this.renewalInvoice(sub.advertiser, sub));
    try {
      await this.pay(sub.advertiser, inv, 'off_session');
      return 'paid';
    } catch {
      const attempts = sub.failedAttempts + 1;
      if (attempts > RETRY_DAYS.length) {
        await this.invoices.void(inv.id, 'Plan ended after failed payments').catch(() => undefined);
        await this.end(sub, `Payment failed ${attempts} times`);
        return 'canceled';
      }
      await this.prisma.advertiserSubscription.update({
        where: { id: sub.id },
        data: { failedAttempts: attempts, nextRetryAt: new Date(Date.now() + RETRY_DAYS[attempts - 1] * DAY) },
      });
      return 'failed';
    }
  }

  /** The unpaid invoice for the next month (a planned downgrade is billed at its new price) */
  private async renewalInvoice(adv: AdvertiserProfile, sub: SubWithPlan) {
    const plan = sub.pendingPlanId ? ((await this.prisma.adPlan.findUnique({ where: { id: sub.pendingPlanId } })) ?? sub.plan) : sub.plan;
    const start = sub.currentPeriodEnd ?? new Date();
    const end = addMonths(start);
    const topic = plan.exclusiveTopic ? sub.sponsorTopic : null;
    return this.invoices.createOpen(adv, {
      reason: 'renewal',
      subscriptionId: sub.id,
      periodStart: start,
      periodEnd: end,
      lines: [{ description: `${plan.name} ad plan${topic ? ` (sponsor: ${await this.topicName(topic)})` : ''}, ${shortDay(start)} – ${shortDay(end)}`, unitAed: Number(plan.priceAed) }],
      meta: { planId: plan.id, sponsorTopic: topic },
    });
  }

  private openRenewal(subscriptionId: string) {
    return this.prisma.invoice.findFirst({ where: { subscriptionId, status: 'open', reason: 'renewal' }, orderBy: { createdAt: 'desc' } });
  }

  /** End a plan now: ads stop, open invoices are voided, the advertiser is told. */
  private async end(sub: SubWithPlan & { advertiser?: AdvertiserProfile }, reason: string) {
    await this.prisma.advertiserSubscription.update({
      where: { id: sub.id },
      data: { status: 'canceled', canceledAt: new Date(), cancelReason: reason, cancelAtPeriodEnd: false, pendingPlanId: null, nextRetryAt: null },
    });
    await this.prisma.invoice.updateMany({ where: { subscriptionId: sub.id, status: 'open' }, data: { status: 'void', voidedAt: new Date() } });
    const userId = sub.advertiser?.userId ?? (await this.prisma.advertiserProfile.findUniqueOrThrow({ where: { id: sub.advertiserId } })).userId;
    await this.notifications.notify({ userId, type: 'plan_ended', message: sub.plan.name });
    this.logger.log(`Plan ${sub.plan.name} ended for advertiser ${sub.advertiserId}: ${reason}`);
  }

  private async switchPlan(subscriptionId: string, plan: AdPlan, topic: string | null) {
    const sub = await this.prisma.advertiserSubscription.update({
      where: { id: subscriptionId },
      data: { planId: plan.id, sponsorTopic: plan.exclusiveTopic ? topic : null, pendingPlanId: null },
    });
    await this.pauseExtras(sub.advertiserId, plan.maxActiveAds);
  }

  /** Smaller plan than live ads: pause the newest running ones (they can resume after upgrading). */
  private async pauseExtras(advertiserId: string, max: number | null) {
    if (max == null) return;
    const live = await this.prisma.adCampaign.findMany({ where: { advertiserId, status: { in: COUNTED } }, orderBy: { updatedAt: 'desc' } });
    const extra = live.length - max;
    if (extra <= 0) return;
    const ids = live.slice(0, extra).map((c) => c.id);
    await this.prisma.adCampaign.updateMany({ where: { id: { in: ids }, status: 'active' }, data: { status: 'paused' } });
    await this.prisma.adCampaign.updateMany({ where: { id: { in: ids }, status: 'pending_review' }, data: { status: 'draft' } });
    this.logger.log(`Paused ${extra} campaign(s) of ${advertiserId} to fit the plan`);
  }

  private async subForAdmin(id: string) {
    const sub = await this.prisma.advertiserSubscription.findUnique({ where: { id }, include: { plan: true, advertiser: true } });
    if (!sub) throw new NotFoundException('Subscription not found');
    return sub;
  }

  private async topicName(slug: string) {
    return (await this.prisma.category.findUnique({ where: { slug } }))?.name ?? slug;
  }

  /** Topic Sponsor needs a free topic; other plans have none */
  private async checkSponsorTopic(plan: AdPlan, topic: string | undefined, advertiserId: string) {
    if (!plan.exclusiveTopic) return null;
    if (!topic) throw new BadRequestException('Choose the topic you want to sponsor');
    if (!(await this.prisma.category.findUnique({ where: { slug: topic } }))) throw new BadRequestException('This topic does not exist');
    if ((await this.plans.takenTopics(advertiserId)).includes(topic)) {
      throw new ConflictException('Another business already sponsors this topic. Choose a different one.');
    }
    return topic;
  }

  private requirePlansMode() {
    if (billingMode() !== 'plans') throw new ForbiddenException('Monthly plans are turned off');
  }
}
