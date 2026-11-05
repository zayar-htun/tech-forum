import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AdPlan } from '../models';

/**
 * How advertisers pay:
 *   "plans"  (default) → monthly packages (Starter, Growth, Pro, Topic Sponsor); views and clicks are free
 *   "wallet"           → prepaid balance, charged per click / per 1,000 views
 * Set ADS_BILLING in .env.
 */
export const billingMode = (): 'plans' | 'wallet' => (process.env.ADS_BILLING === 'wallet' ? 'wallet' : 'plans');

/** Created on first start if there are no plans yet. Admins change them later on /admin → Plans. */
const DEFAULT_PLANS = [
  {
    slug: 'starter',
    name: 'Starter',
    description: 'For a small business trying ads for the first time.',
    priceAed: 199,
    maxActiveAds: 3,
    maxTopics: 1,
    weight: 1,
    exclusiveTopic: false,
    sortOrder: 1,
  },
  {
    slug: 'growth',
    name: 'Growth',
    description: 'More ads and topics, shown twice as often as Starter.',
    priceAed: 399,
    maxActiveAds: 10,
    maxTopics: 3,
    weight: 2,
    exclusiveTopic: false,
    sortOrder: 2,
  },
  {
    slug: 'pro',
    name: 'Pro',
    description: 'Every topic, shown three times as often as Starter.',
    priceAed: 549,
    maxActiveAds: 15,
    maxTopics: null,
    weight: 3,
    exclusiveTopic: false,
    sortOrder: 3,
  },
  {
    slug: 'topic_sponsor',
    name: 'Topic Sponsor',
    description: 'Own one topic: only your ads show there. One sponsor per topic.',
    priceAed: 749,
    maxActiveAds: null,
    maxTopics: 1,
    weight: 3,
    exclusiveTopic: true,
    sortOrder: 4,
  },
];

/** Subscriptions that hold a plan (and a sponsored topic) right now */
export const LIVE_STATUSES = ['active', 'past_due'] as const;

@Injectable()
export class PlansService implements OnModuleInit {
  private readonly logger = new Logger('Plans');

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    try {
      if ((await this.prisma.adPlan.count()) === 0) {
        await this.prisma.adPlan.createMany({ data: DEFAULT_PLANS });
        this.logger.log('Created the 4 default ad plans (edit them on /admin → Plans)');
      }
    } catch (e) {
      // e.g. migration not run yet: the API still starts
      this.logger.warn(`Could not check ad plans: ${(e as Error).message}`);
    }
  }

  /** Plans advertisers can choose, plus topics already taken by a Topic Sponsor */
  async publicList() {
    const [plans, taken] = await Promise.all([
      this.prisma.adPlan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      this.takenTopics(),
    ]);
    return { mode: billingMode(), vatPercent: Number(process.env.ADS_VAT_PERCENT ?? 5), plans: plans.map((p) => this.view(p)), takenTopics: taken };
  }

  async takenTopics(exceptAdvertiserId?: string) {
    const rows = await this.prisma.advertiserSubscription.findMany({
      where: {
        sponsorTopic: { not: null },
        status: { in: [...LIVE_STATUSES] },
        ...(exceptAdvertiserId ? { advertiserId: { not: exceptAdvertiserId } } : {}),
      },
      select: { sponsorTopic: true },
    });
    return rows.map((r) => r.sponsorTopic!);
  }

  async bySlug(slug: string) {
    const plan = await this.prisma.adPlan.findUnique({ where: { slug } });
    if (!plan || !plan.isActive) throw new NotFoundException('This plan is not available');
    return plan;
  }

  // ---------- admin ----------

  async adminList() {
    const plans = await this.prisma.adPlan.findMany({
      orderBy: { sortOrder: 'asc' },
      include: { _count: { select: { subscriptions: { where: { status: { in: [...LIVE_STATUSES] } } } } } },
    });
    return plans.map((p) => ({ ...this.view(p), isActive: p.isActive, subscribers: p._count.subscriptions }));
  }

  async adminUpdate(
    id: string,
    dto: { name?: string; description?: string; priceAed?: number; maxActiveAds?: number | null; maxTopics?: number | null; weight?: number; isActive?: boolean },
  ) {
    const plan = await this.prisma.adPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.exclusiveTopic && dto.maxTopics !== undefined && dto.maxTopics !== 1) {
      throw new BadRequestException('A Topic Sponsor plan always covers exactly 1 topic');
    }
    const updated = await this.prisma.adPlan.update({ where: { id }, data: dto });
    return { ...this.view(updated), isActive: updated.isActive };
  }

  view(p: AdPlan) {
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      priceAed: Number(p.priceAed),
      maxActiveAds: p.maxActiveAds,
      maxTopics: p.maxTopics,
      weight: p.weight,
      exclusiveTopic: p.exclusiveTopic,
    };
  }
}
