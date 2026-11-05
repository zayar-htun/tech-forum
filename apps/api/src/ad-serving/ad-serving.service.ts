import { Injectable, Logger } from '@nestjs/common';
import { urlFromKey } from '../storage/file-url';
import { randomBytes } from 'crypto';
import { billingMode } from '../billing/plans.service';
import { CTAS } from '../campaigns/campaign-options';
import { PrismaService } from '../database/prisma.service';
import { AdPlacement } from '../models';
import { NotificationsService } from '../notifications/notifications.service';
import { AdTokenData, makeToken, readToken } from './ad-token';

const TOKEN_LIFETIME = 60 * 60 * 1000; // an ad on screen can be viewed/clicked for 1 hour
/** Below this balance (AED) the advertiser gets a "low balance" notification */
const LOW_BALANCE = Number(process.env.ADS_LOW_BALANCE ?? 50);
/** Rough click rate used to compare per-click bids with per-1,000-view bids */
const EXPECTED_CTR = 0.01;

/** Which emirate a question is about, from its free-text location ("Dubai, UAE" → dubai) */
const EMIRATE_WORDS: [string, RegExp][] = [
  ['abu_dhabi', /abu\s*dhabi|al\s*ain/i],
  ['dubai', /dubai|jebel\s*ali|difc/i],
  ['sharjah', /sharjah/i],
  ['ajman', /ajman/i],
  ['umm_al_quwain', /umm\s*al\s*quwain|\buaq\b/i],
  ['ras_al_khaimah', /ras\s*al\s*khaimah|\brak\b/i],
  ['fujairah', /fujairah/i],
];
export const emirateOf = (where?: string | null) => (where ? (EMIRATE_WORDS.find(([, re]) => re.test(where))?.[0] ?? null) : null);

/** Start of today in the UAE (daily budgets reset at midnight Dubai time) */
const startOfTodayUae = () => {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
  return new Date(`${ymd}T00:00:00+04:00`);
};

export interface ServeQuery {
  placement: AdPlacement;
  category?: string;
  /** the question's location text, e.g. "Dubai, UAE" */
  where?: string;
  lang?: 'en' | 'ar';
  count: number;
}

/**
 * Picks which ads to show, and records views and clicks.
 *
 * Monthly plans (ADS_BILLING=plans, the default):
 *   only advertisers with a paid, active plan are shown; views and clicks cost nothing extra;
 *   a plan's "share" (weight) sets how often its ads win a spot (Pro 3× Starter);
 *   on a Topic Sponsor's topic, only the sponsor's ads are shown.
 *
 * Prepaid wallet (ADS_BILLING=wallet) — who pays what:
 *   per-click campaigns (cpc) → the bid, on each click
 *   per-1,000-views (cpm)     → bid / 1000, on each view
 * A campaign stops being shown when: its daily budget is used today, its total budget
 * is used, its dates are over, or the advertiser's balance can't pay one more click/view.
 */
@Injectable()
export class AdServingService {
  private readonly logger = new Logger('AdServing');
  /** tokens already counted (so refreshing/scrolling doesn't count twice) */
  private seen = new Map<string, number>();

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  async serve(q: ServeQuery) {
    const now = new Date();
    const plans = billingMode() === 'plans';
    const emirate = emirateOf(q.where);

    // Targeting: a page about a topic/emirate only shows ads for that topic/emirate (or "all").
    // A mixed page (e.g. the home feed, no single topic) can show topic-targeted ads too.
    const campaigns = await this.prisma.adCampaign.findMany({
      where: {
        status: 'active',
        startDate: { lte: now },
        AND: [
          { OR: [{ endDate: null }, { endDate: { gte: now } }] },
          ...(q.category ? [{ OR: [{ targetCategories: { isEmpty: true } }, { targetCategories: { has: q.category } }] }] : []),
          ...(emirate ? [{ OR: [{ targetEmirates: { isEmpty: true } }, { targetEmirates: { has: emirate } }] }] : []),
          ...(q.lang ? [{ OR: [{ targetLanguages: { isEmpty: true } }, { targetLanguages: { has: q.lang } }] }] : []),
        ],
        placements: { has: q.placement },
        advertiser: plans
          ? {
              status: 'approved',
              subscription: { status: 'active', OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: now } }] },
            }
          : { status: 'approved', balance: { gt: 0 } },
        ads: { some: { isActive: true } },
      },
      include: {
        ads: { where: { isActive: true } },
        advertiser: { select: { balance: true, subscription: { select: { sponsorTopic: true, plan: { select: { weight: true, exclusiveTopic: true } } } } } },
      },
      take: 200,
    });
    if (!campaigns.length) return [];

    // How much each campaign spent today
    const today = await this.prisma.adEvent.groupBy({
      by: ['campaignId'],
      where: { campaignId: { in: campaigns.map((c) => c.id) }, createdAt: { gte: startOfTodayUae() } },
      _sum: { cost: true },
    });
    const spentToday = new Map(today.map((t) => [t.campaignId, Number(t._sum.cost ?? 0)]));

    let eligible = campaigns.filter((c) => {
      if (plans) {
        // a Topic Sponsor's ads run only in their topic (or on mixed pages like the home feed)
        const sub = c.advertiser.subscription;
        return !(sub?.plan.exclusiveTopic && q.category && q.category !== sub.sponsorTopic);
      }
      const bid = Number(c.bid);
      const unitCost = c.pricingType === 'cpm' ? bid / 1000 : bid;
      if (Number(c.advertiser.balance) < unitCost) return false;
      if (c.totalBudget != null && Number(c.spent) + unitCost > Number(c.totalBudget)) return false;
      if ((spentToday.get(c.id) ?? 0) + unitCost > Number(c.dailyBudget)) return false;
      return true;
    });

    // The topic's sponsor owns the spot: nobody else is shown there.
    if (plans && q.category) {
      const sponsor = eligible.filter((c) => c.advertiser.subscription?.plan.exclusiveTopic && c.advertiser.subscription.sponsorTopic === q.category);
      if (sponsor.length) eligible = sponsor;
    }

    // Plans: the plan's share decides how often it wins. Wallet: higher bids win more often
    // (bids compared as "value per 1,000 views"). Both with some randomness.
    const value = (c: (typeof eligible)[number]) =>
      plans
        ? (c.advertiser.subscription?.plan.weight ?? 1)
        : c.pricingType === 'cpm'
          ? Number(c.bid)
          : Number(c.bid) * EXPECTED_CTR * 1000;
    const picked = eligible
      .map((c) => ({ c, score: Math.random() ** (1 / Math.max(value(c), 0.01)) })) // weighted random order
      .sort((a, b) => b.score - a.score)
      .slice(0, q.count)
      .map(({ c }) => c);

    return picked.map((c) => {
      const ad = c.ads[Math.floor(Math.random() * c.ads.length)];
      const token = makeToken({
        adId: ad.id,
        campaignId: c.id,
        placement: q.placement,
        category: q.category ?? null,
        exp: Date.now() + TOKEN_LIFETIME,
        n: randomBytes(6).toString('base64url'),
      });
      return {
        token,
        businessName: ad.businessName,
        headline: ad.headline,
        text: ad.text,
        imageUrl: urlFromKey(ad.imageKey, ad.imageUrl),
        logoUrl: urlFromKey(ad.logoKey, ad.logoUrl),
        ctaLabel: CTAS[ad.cta] ?? 'Learn more',
        linkUrl: ad.linkUrl,
      };
    });
  }

  /** The ad was on screen. Counted once per token. */
  async view(token: string) {
    const data = this.check(token, 'view');
    if (data) await this.record(data, 'impression');
  }

  /**
   * Someone clicked: count it (once per token) and return the advertiser's link
   * to redirect to. Returns null if the token is broken.
   */
  async click(token: string, count: boolean) {
    const data = readToken(token);
    if (!data) return null;
    const ad = await this.prisma.ad.findUnique({ where: { id: data.adId }, include: { campaign: { select: { name: true } } } });
    if (!ad) return null;
    if (count && this.check(token, 'click')) await this.record(data, 'click');
    return withUtm(ad.linkUrl, ad.campaign.name);
  }

  // ---------- helpers ----------

  /** Valid, not expired, not counted before */
  private check(token: string, kind: 'view' | 'click'): AdTokenData | null {
    const data = readToken(token);
    if (!data || data.exp < Date.now()) return null;
    const key = `${kind}:${data.n}`;
    if (this.seen.has(key)) return null;
    this.seen.set(key, data.exp);
    if (this.seen.size > 50_000) this.cleanup();
    return data;
  }

  private cleanup() {
    const now = Date.now();
    for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
  }

  /** Save the view/click and charge the advertiser in one transaction. */
  private async record(t: AdTokenData, type: 'impression' | 'click') {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const c = await tx.adCampaign.findUnique({
          where: { id: t.campaignId },
          select: { id: true, name: true, pricingType: true, bid: true, advertiserId: true, advertiser: { select: { userId: true, balance: true } } },
        });
        if (!c) return null;

        const bid = Number(c.bid);
        // monthly plans already paid for the month: views and clicks are only counted
        let cost = billingMode() === 'plans' ? 0 : type === 'click' && c.pricingType === 'cpc' ? bid : type === 'impression' && c.pricingType === 'cpm' ? bid / 1000 : 0;
        cost = Math.round(cost * 10_000) / 10_000;
        if (cost > 0) {
          // only charge if the balance covers it (never goes below zero)
          const paid = await tx.advertiserProfile.updateMany({
            where: { id: c.advertiserId, balance: { gte: cost } },
            data: { balance: { decrement: cost } },
          });
          if (paid.count === 0) cost = 0;
        }
        await tx.adEvent.create({
          data: { adId: t.adId, campaignId: c.id, type, placement: t.placement as AdPlacement, categorySlug: t.category, cost },
        });
        await tx.ad.update({ where: { id: t.adId }, data: type === 'click' ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } } });
        if (cost > 0) await tx.adCampaign.update({ where: { id: c.id }, data: { spent: { increment: cost } } });
        const before = Number(c.advertiser.balance);
        return { userId: c.advertiser.userId, before, after: before - cost };
      });

      // Crossed below the low-balance line → tell the advertiser once
      if (result && result.before >= LOW_BALANCE && result.after < LOW_BALANCE) {
        await this.notifications.notify({ userId: result.userId, type: 'low_balance', message: `AED ${result.after.toFixed(2)} left` });
      }
    } catch (e) {
      this.logger.error(`Could not record ${type} for ad ${t.adId}: ${(e as Error).message}`);
    }
  }
}

/** Adds utm_source/medium/campaign so advertisers see LegalForum visits in Google Analytics */
function withUtm(link: string, campaign: string) {
  try {
    const url = new URL(link);
    if (!url.searchParams.has('utm_source')) {
      url.searchParams.set('utm_source', 'legalforum');
      url.searchParams.set('utm_medium', 'cpc');
      url.searchParams.set('utm_campaign', campaign.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60));
    }
    return url.toString();
  } catch {
    return link;
  }
}
