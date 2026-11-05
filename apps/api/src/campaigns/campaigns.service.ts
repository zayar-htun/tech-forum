import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { urlFromKey } from '../storage/file-url';
import { billingMode } from '../billing/plans.service';
import { SubscriptionsService } from '../billing/subscriptions.service';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { adReviewEmail } from '../mail/templates';
import { Ad, AdCampaign, AdvertiserProfile } from '../models';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import {
  CTAS,
  EMIRATES,
  LANGUAGES,
  LIMITS,
  MAX_BID,
  MAX_DAILY_BUDGET,
  MIN_DAILY_BUDGET,
  OBJECTIVES,
  PLACEMENTS,
} from './campaign-options';
import { CampaignDto } from './campaigns.dto';

const SALES_EMAIL = process.env.SALES_EMAIL ?? 'ajishstephen10@gmail.com';
const WEB = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
const TZ = 'Asia/Dubai';

/** Today's date in the UAE as YYYY-MM-DD */
const todayUae = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
/** Date → YYYY-MM-DD in the UAE */
const uaeDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const startOfDay = (ymd: string) => new Date(`${ymd}T00:00:00+04:00`);
const endOfDay = (ymd: string) => new Date(`${ymd}T23:59:59.999+04:00`);

type CampaignWithAd = AdCampaign & { ads: Ad[] };

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger('Campaigns');

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private mail: MailService,
    private notifications: NotificationsService,
    private subscriptions: SubscriptionsService,
  ) {}

  /** Everything the "Create ad" form needs to draw its choices */
  async options() {
    const categories = await this.prisma.category.findMany({ orderBy: { sortOrder: 'asc' }, select: { slug: true, name: true } });
    return {
      objectives: Object.entries(OBJECTIVES).map(([value, o]) => ({ value, ...o })),
      placements: Object.entries(PLACEMENTS).map(([value, p]) => ({ value, ...p })),
      emirates: Object.entries(EMIRATES).map(([value, label]) => ({ value, label })),
      languages: Object.entries(LANGUAGES).map(([value, label]) => ({ value, label })),
      ctas: Object.entries(CTAS).map(([value, label]) => ({ value, label })),
      categories,
      minDailyBudget: MIN_DAILY_BUDGET,
      maxDailyBudget: MAX_DAILY_BUDGET,
      maxBid: MAX_BID,
      limits: LIMITS,
      today: todayUae(),
      /** "plans" = monthly packages (no bids/budgets), "wallet" = pay per click/view */
      billing: billingMode(),
    };
  }

  // ---------- advertiser ----------

  async list(userId: string) {
    const adv = await this.approvedAdvertiser(userId);
    const rows = await this.prisma.adCampaign.findMany({
      where: { advertiserId: adv.id },
      include: { ads: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    const planOk = await this.planOk(adv.id);
    return rows.map((c) => this.view(c, adv, planOk));
  }

  async get(userId: string, id: string) {
    const adv = await this.approvedAdvertiser(userId);
    return this.view(await this.own(adv, id), adv, await this.planOk(adv.id));
  }

  async create(userId: string, dto: CampaignDto) {
    const adv = await this.approvedAdvertiser(userId);
    const data = await this.checkCampaign(dto);
    const creative = await this.checkCreative(dto, userId, null);
    const submit = dto.submit === true;
    if (submit) await this.checkPlan(adv.id, dto.targetCategories);

    const c = await this.prisma.adCampaign.create({
      data: {
        ...data,
        advertiserId: adv.id,
        status: submit ? 'pending_review' : 'draft',
        submittedAt: submit ? new Date() : null,
        ads: { create: creative },
      },
      include: { ads: true },
    });
    if (submit) this.emailReviewers(c, adv);
    return this.view(c, adv, await this.planOk(adv.id));
  }

  /**
   * Edit a campaign. A draft can stay a draft; anything else goes back to
   * "In review" (an active ad stops until the change is approved).
   */
  async update(userId: string, id: string, dto: CampaignDto) {
    const adv = await this.approvedAdvertiser(userId);
    const current = await this.own(adv, id);
    if (current.status === 'ended') throw new ConflictException('This campaign has ended. Create a new one instead.');

    const data = await this.checkCampaign(dto, current);
    const ad = current.ads[0] ?? null;
    const creative = await this.checkCreative(dto, userId, ad);
    const canStayDraft = current.status === 'draft' || current.status === 'rejected';
    const submit = dto.submit === true || !canStayDraft;
    if (submit) await this.checkPlan(adv.id, dto.targetCategories, id);

    const c = await this.prisma.adCampaign.update({
      where: { id },
      data: {
        ...data,
        status: submit ? 'pending_review' : 'draft',
        submittedAt: submit ? new Date() : current.submittedAt,
        rejectionReason: submit ? null : current.rejectionReason,
        ads: ad ? { update: { where: { id: ad.id }, data: creative } } : { create: creative },
      },
      include: { ads: { orderBy: { createdAt: 'asc' } } },
    });
    if (submit) this.emailReviewers(c, adv);
    return this.view(c, adv, await this.planOk(adv.id));
  }

  async pause(userId: string, id: string) {
    const adv = await this.approvedAdvertiser(userId);
    const c = await this.own(adv, id);
    if (c.status !== 'active') throw new ConflictException('Only a running campaign can be paused');
    return this.view(await this.setStatus(id, 'paused'), adv, await this.planOk(adv.id));
  }

  async resume(userId: string, id: string) {
    const adv = await this.approvedAdvertiser(userId);
    const c = await this.own(adv, id);
    if (c.status !== 'paused') throw new ConflictException('Only a paused campaign can be resumed');
    await this.checkPlan(adv.id, c.targetCategories, id);
    return this.view(await this.setStatus(id, 'active'), adv, await this.planOk(adv.id));
  }

  /** Delete a campaign that never ran. Campaigns that spent money are kept for the records. */
  async remove(userId: string, id: string) {
    const adv = await this.approvedAdvertiser(userId);
    const c = await this.own(adv, id);
    if (Number(c.spent) > 0 || c.status === 'active' || c.status === 'paused') {
      throw new ConflictException('This campaign has already run. Pause it instead of deleting it.');
    }
    await this.prisma.adCampaign.delete({ where: { id } });
    return { deleted: true };
  }

  // ---------- admin review ----------

  async pendingReview() {
    const rows = await this.prisma.adCampaign.findMany({
      where: { status: 'pending_review' },
      include: { ads: { orderBy: { createdAt: 'asc' } }, advertiser: true },
      orderBy: { submittedAt: 'asc' },
    });
    return rows.map((c) => ({
      ...this.view(c, c.advertiser, true),
      advertiser: {
        userId: c.advertiser.userId,
        companyName: c.advertiser.companyName,
        website: c.advertiser.website,
        contactName: c.advertiser.contactName,
        contactPhone: c.advertiser.contactPhone,
        balance: Number(c.advertiser.balance),
      },
    }));
  }

  async approve(id: string, adminId: string) {
    const c = await this.forReview(id);
    const updated = await this.prisma.adCampaign.update({
      where: { id },
      data: { status: 'active', reviewedById: adminId, reviewedAt: new Date(), rejectionReason: null },
      include: { ads: true, advertiser: true },
    });
    await this.notifications.notify({ userId: c.advertiser.userId, type: 'campaign_approved', actorId: adminId, campaignId: id });
    return this.view(updated, updated.advertiser, true);
  }

  async reject(id: string, adminId: string, reason: string) {
    const c = await this.forReview(id);
    const updated = await this.prisma.adCampaign.update({
      where: { id },
      data: { status: 'rejected', reviewedById: adminId, reviewedAt: new Date(), rejectionReason: reason },
      include: { ads: true, advertiser: true },
    });
    await this.notifications.notify({ userId: c.advertiser.userId, type: 'campaign_rejected', actorId: adminId, campaignId: id, message: reason });
    return this.view(updated, updated.advertiser, true);
  }

  // ---------- checks ----------

  /** Monthly plans: does this advertiser have a paid, active plan? (wallet mode: always true) */
  private async planOk(advertiserId: string) {
    return billingMode() !== 'plans' || !!(await this.subscriptions.activePlan(advertiserId));
  }

  /**
   * Monthly plans: an ad can only go to review / run within the plan's limits —
   * number of live ads, number of topics, and a Topic Sponsor's own topic.
   */
  private async checkPlan(advertiserId: string, targetCategories: string[], campaignId?: string) {
    if (billingMode() !== 'plans') return;
    const sub = await this.subscriptions.activePlan(advertiserId);
    if (!sub) throw new ForbiddenException('Choose a monthly plan before submitting ads. You can save this ad as a draft for now.');
    const plan = sub.plan;

    if (plan.maxActiveAds != null) {
      const live = await this.subscriptions.countLiveAds(advertiserId, campaignId);
      if (live >= plan.maxActiveAds) {
        throw new ConflictException(
          `Your ${plan.name} plan allows ${plan.maxActiveAds} live ads (in review or running). Pause or delete one, or upgrade your plan.`,
        );
      }
    }

    const topics = [...new Set(targetCategories)];
    if (plan.exclusiveTopic) {
      const name = (await this.prisma.category.findUnique({ where: { slug: sub.sponsorTopic ?? '' } }))?.name ?? sub.sponsorTopic;
      if (topics.length !== 1 || topics[0] !== sub.sponsorTopic) {
        throw new BadRequestException(`As the Topic Sponsor of ${name}, your ads run in that topic only. Choose “${name}” as the topic.`);
      }
    } else if (plan.maxTopics != null) {
      const n = plan.maxTopics;
      if (topics.length === 0) {
        throw new BadRequestException(`Your ${plan.name} plan covers up to ${n} topic${n === 1 ? '' : 's'}. Choose ${n === 1 ? 'it' : 'them'} in Audience instead of “All topics”.`);
      }
      if (topics.length > n) {
        throw new BadRequestException(`Your ${plan.name} plan covers up to ${n} topic${n === 1 ? '' : 's'}. Remove ${topics.length - n} in Audience, or upgrade your plan.`);
      }
    }
  }

  private async approvedAdvertiser(userId: string) {
    const adv = await this.prisma.advertiserProfile.findUnique({ where: { userId } });
    if (!adv || adv.status !== 'approved') throw new ForbiddenException('Your advertiser account is not approved yet');
    return adv;
  }

  private async own(adv: AdvertiserProfile, id: string): Promise<CampaignWithAd> {
    const c = await this.prisma.adCampaign.findFirst({
      where: { id, advertiserId: adv.id },
      include: { ads: { orderBy: { createdAt: 'asc' } } },
    });
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  private async forReview(id: string) {
    const c = await this.prisma.adCampaign.findUnique({ where: { id }, include: { advertiser: true } });
    if (!c) throw new NotFoundException('Campaign not found');
    if (c.status !== 'pending_review') throw new ConflictException('This campaign is not waiting for review');
    return c;
  }

  private setStatus(id: string, status: 'active' | 'paused') {
    return this.prisma.adCampaign.update({ where: { id }, data: { status }, include: { ads: { orderBy: { createdAt: 'asc' } } } });
  }

  /** Budget, bid, dates and topics → database fields */
  private async checkCampaign(dto: CampaignDto, current?: AdCampaign) {
    // Monthly plans: no goal, bid or budget (the plan pays for all views and clicks).
    // The columns still get fixed values so the wallet mode can be switched back on later.
    const plans = billingMode() === 'plans';
    const objective = plans ? 'traffic' : dto.objective;
    if (!objective) throw new BadRequestException('Choose a goal');
    const o = OBJECTIVES[objective];
    const bid = plans ? o.minBid : dto.bid;
    const dailyBudget = plans ? MIN_DAILY_BUDGET : dto.dailyBudget;
    const totalBudget = plans ? null : (dto.totalBudget ?? null);
    if (bid == null) throw new BadRequestException(`Enter your ${o.bidLabel.toLowerCase()}`);
    if (dailyBudget == null) throw new BadRequestException('Enter a daily budget');
    if (bid < o.minBid) throw new BadRequestException(`Your ${o.bidLabel.toLowerCase()} must be at least AED ${o.minBid.toFixed(2)}`);
    if (bid > MAX_BID) throw new BadRequestException(`Your bid can be at most AED ${MAX_BID}`);
    if (totalBudget != null && totalBudget < dailyBudget) {
      throw new BadRequestException('The total budget must be at least the daily budget');
    }

    // Start date: today or later (an already-started campaign may keep its start date)
    const keepsStart = current && uaeDate(current.startDate) === dto.startDate;
    if (!keepsStart && dto.startDate < todayUae()) throw new BadRequestException('The start date cannot be in the past');
    if (dto.endDate && dto.endDate < dto.startDate) throw new BadRequestException('The end date must be after the start date');
    if (dto.endDate && dto.endDate < todayUae()) throw new BadRequestException('The end date cannot be in the past');

    const slugs = [...new Set(dto.targetCategories)];
    if (slugs.length) {
      const found = await this.prisma.category.count({ where: { slug: { in: slugs } } });
      if (found !== slugs.length) throw new BadRequestException('One of the topics does not exist');
    }

    return {
      name: dto.name,
      objective,
      pricingType: o.pricingType,
      bid,
      dailyBudget,
      totalBudget,
      startDate: startOfDay(dto.startDate),
      endDate: dto.endDate ? endOfDay(dto.endDate) : null,
      targetCategories: slugs,
      targetEmirates: [...new Set(dto.targetEmirates)],
      targetLanguages: [...new Set(dto.targetLanguages)],
      placements: [...new Set(dto.placements)] as (keyof typeof PLACEMENTS)[],
    };
  }

  /** The ad text + images → database fields. Images must be the advertiser's own uploads. */
  private async checkCreative(dto: CampaignDto, userId: string, current: Ad | null) {
    const a = dto.ad;
    const image = await this.checkImage(a.imageKey ?? null, current?.imageKey ?? null, userId);
    const logo = await this.checkImage(a.logoKey ?? null, current?.logoKey ?? null, userId);
    return {
      businessName: a.businessName,
      headline: a.headline,
      text: a.text ? a.text : null,
      linkUrl: a.linkUrl,
      cta: a.cta,
      imageKey: image?.key ?? null,
      imageUrl: image?.url ?? null,
      logoKey: logo?.key ?? null,
      logoUrl: logo?.url ?? null,
    };
  }

  private async checkImage(key: string | null, previous: string | null, userId: string) {
    if (!key) return null;
    if (key !== previous) {
      if (!key.startsWith(`media/${userId}/`)) throw new BadRequestException('You can only use images you uploaded');
      const file = await this.storage.inspect(key);
      if (!file) throw new BadRequestException('An image did not finish uploading. Please upload it again.');
      if (!file.contentType.startsWith('image/')) throw new BadRequestException('Ads can only use JPG, PNG, WebP or GIF images');
    }
    return { key, url: this.storage.publicUrl(key) };
  }

  /** Let the team know there's an ad to review (the campaign is saved either way). */
  private emailReviewers(c: CampaignWithAd, adv: AdvertiserProfile) {
    const ad = c.ads[0];
    const rows: [string, string][] = [
      ...(billingMode() === 'wallet'
        ? ([
            ['Goal', OBJECTIVES[c.objective].label],
            ['Bid', `AED ${Number(c.bid).toFixed(2)} ${c.pricingType === 'cpc' ? 'per click' : 'per 1,000 views'}`],
            ['Daily budget', `AED ${Number(c.dailyBudget).toFixed(2)}`],
          ] as [string, string][])
        : []),
      ['Starts', uaeDate(c.startDate)],
      ['Headline', ad?.headline ?? '—'],
      ['Link', ad?.linkUrl ?? '—'],
    ];
    this.mail
      .send(adReviewEmail(SALES_EMAIL, adv.companyName, c.name, rows, `${WEB}/admin`))
      .catch((e) => this.logger.error(`Review email for campaign ${c.id} failed: ${(e as Error).message}`));
  }

  // ---------- output ----------

  private view(c: CampaignWithAd, adv: AdvertiserProfile, planOk: boolean) {
    const now = new Date();
    const spent = Number(c.spent);
    const total = c.totalBudget == null ? null : Number(c.totalBudget);

    // What the advertiser sees: running, scheduled, ended, or waiting for funds
    let state: string = c.status;
    if (c.status === 'active') {
      if (c.endDate && c.endDate < now) state = 'ended';
      else if (total != null && spent >= total) state = 'budget_spent';
      else if (c.startDate > now) state = 'scheduled';
      else if (billingMode() === 'plans' && !planOk) state = 'no_plan';
      else if (billingMode() === 'wallet' && Number(adv.balance) <= 0) state = 'no_funds';
      else state = 'live';
    }

    const impressions = c.ads.reduce((s, a) => s + a.impressions, 0);
    const clicks = c.ads.reduce((s, a) => s + a.clicks, 0);
    const ad = c.ads[0];
    return {
      id: c.id,
      name: c.name,
      objective: c.objective,
      objectiveLabel: OBJECTIVES[c.objective].label,
      pricingType: c.pricingType,
      bid: Number(c.bid),
      dailyBudget: Number(c.dailyBudget),
      totalBudget: total,
      spent,
      startDate: uaeDate(c.startDate),
      endDate: c.endDate ? uaeDate(c.endDate) : null,
      targetCategories: c.targetCategories,
      targetEmirates: c.targetEmirates,
      targetLanguages: c.targetLanguages,
      placements: c.placements,
      status: c.status,
      state,
      rejectionReason: c.rejectionReason,
      submittedAt: c.submittedAt,
      reviewedAt: c.reviewedAt,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      stats: { impressions, clicks, ctr: impressions ? Math.round((clicks / impressions) * 10000) / 100 : 0 },
      ad: ad
        ? {
            id: ad.id,
            businessName: ad.businessName,
            headline: ad.headline,
            text: ad.text,
            linkUrl: ad.linkUrl,
            cta: ad.cta,
            ctaLabel: CTAS[ad.cta] ?? ad.cta,
            imageKey: ad.imageKey,
            imageUrl: urlFromKey(ad.imageKey, ad.imageUrl),
            logoKey: ad.logoKey,
            logoUrl: urlFromKey(ad.logoKey, ad.logoUrl),
          }
        : null,
    };
  }
}
