// Shapes returned by the API (only what the Ads Manager needs).

export type Role = 'user' | 'lawyer' | 'moderator' | 'admin' | 'advertiser';

export interface PublicUser {
  id: string;
  name: string;
  role: Role;
  verified: boolean;
  avatarUrl: string | null;
  reputation: number;
}

/** GET /advertisers/me → advertiser */
export interface Advertiser {
  id: string;
  userId: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  companyName: string;
  businessType: string;
  businessTypeLabel: string;
  website: string | null;
  tradeLicenseNumber: string;
  tradeLicenseAuthority: string;
  contactName: string;
  contactTitle: string | null;
  contactPhone: string;
  billingEmail: string;
  billingAddress: string | null;
  vatNumber: string | null;
  monthlyBudget: string | null;
  monthlyBudgetLabel: string | null;
  message: string | null;
  rejectionReason: string | null;
  approvedAt: string | null;
  /** AED */
  balance: number;
  appliedAt: string;
}

/** One wallet top-up (GET /advertisers/me/billing → payments) */
export interface Payment {
  id: string;
  /** credit added, before VAT */
  amount: number;
  vatAmount: number;
  /** charged to the card */
  total: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';
  /** set for monthly plan invoices */
  planName: string | null;
  invoiceNumber: string | null;
  invoiceUrl: string | null;
  invoicePdfUrl: string | null;
  createdAt: string;
  paidAt: string | null;
}

/** GET /advertisers/me/billing */
export interface Billing {
  mode: 'plans' | 'wallet';
  balance: number;
  currency: string;
  vatPercent: number;
  minTopUp: number;
  maxTopUp: number;
  presets: number[];
  /** false when STRIPE_SECRET_KEY isn't set in the API */
  paymentsEnabled: boolean;
  billingEmail: string;
  payments: Payment[];
}

// ---------- campaigns ----------

export type Objective = 'traffic' | 'awareness';
export type Placement = 'question_list_inline' | 'question_page';

/** GET /campaigns/options */
export interface CampaignOptions {
  objectives: {
    value: Objective;
    label: string;
    description: string;
    pricingType: 'cpc' | 'cpm';
    bidLabel: string;
    minBid: number;
    suggestedBid: number;
  }[];
  placements: { value: Placement; label: string; description: string }[];
  emirates: { value: string; label: string }[];
  languages: { value: 'en' | 'ar'; label: string }[];
  ctas: { value: string; label: string }[];
  categories: { slug: string; name: string }[];
  minDailyBudget: number;
  maxDailyBudget: number;
  maxBid: number;
  limits: { name: number; businessName: number; headline: number; text: number };
  /** YYYY-MM-DD in the UAE */
  today: string;
  /** plans = monthly packages (no bids/budgets); wallet = pay per click/view */
  billing: 'plans' | 'wallet';
}

/** The ad people see */
export interface AdCreative {
  businessName: string;
  headline: string;
  text: string;
  linkUrl: string;
  cta: string;
  imageKey: string | null;
  imageUrl: string | null;
  logoKey: string | null;
  logoUrl: string | null;
}

/** What the Create ad form sends (POST /campaigns, PUT /campaigns/:id) */
export interface CampaignInput {
  name: string;
  /** pay-per-click wallet only (not sent with monthly plans) */
  objective?: Objective;
  bid?: number;
  dailyBudget?: number;
  totalBudget?: number | null;
  startDate: string;
  endDate: string | null;
  targetCategories: string[];
  targetEmirates: string[];
  targetLanguages: ('en' | 'ar')[];
  placements: Placement[];
  ad: Omit<AdCreative, 'imageUrl' | 'logoUrl'>;
  submit: boolean;
}

export type CampaignStatus = 'draft' | 'pending_review' | 'active' | 'paused' | 'ended' | 'rejected';
/** status + time/budget: live, scheduled, ended, budget_spent, no_funds, or the status itself */
export type CampaignState = CampaignStatus | 'live' | 'scheduled' | 'budget_spent' | 'no_funds' | 'no_plan';

export interface Campaign {
  id: string;
  name: string;
  objective: Objective;
  objectiveLabel: string;
  pricingType: 'cpc' | 'cpm';
  bid: number;
  dailyBudget: number;
  totalBudget: number | null;
  spent: number;
  startDate: string;
  endDate: string | null;
  targetCategories: string[];
  targetEmirates: string[];
  targetLanguages: ('en' | 'ar')[];
  placements: Placement[];
  status: CampaignStatus;
  state: CampaignState;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stats: { impressions: number; clicks: number; ctr: number };
  ad: (AdCreative & { id: string; ctaLabel: string }) | null;
}

// ---------- monthly plans ----------

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** AED per month, before VAT */
  priceAed: number;
  /** null = unlimited */
  maxActiveAds: number | null;
  /** null = any number of topics */
  maxTopics: number | null;
  /** share of ad views (1 = Starter) */
  weight: number;
  /** Topic Sponsor: owns one topic */
  exclusiveTopic: boolean;
}

/** GET /ad-plans */
export interface PlansInfo {
  mode: 'plans' | 'wallet';
  vatPercent: number;
  plans: Plan[];
  /** topic slugs that already have a sponsor */
  takenTopics: string[];
}

/** GET /advertisers/me/plan */
export interface MyPlan {
  mode: 'plans' | 'wallet';
  /** default card, e.g. "Visa •••• 4242 (12/28)" */
  card: string | null;
  subscription: {
    id: string;
    status: 'active' | 'past_due' | 'canceled';
    plan: Plan;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    /** downgrade chosen: starts at the next renewal */
    pendingPlan: Plan | null;
    sponsorTopic: string | null;
    failedAttempts: number;
    nextRetryAt: string | null;
    /** past due: the unpaid renewal (AED incl. VAT) */
    amountDue: number | null;
    canceledAt: string | null;
    /** paid and running: ads can be shown */
    usable: boolean;
  } | null;
  /** campaigns in review or running (counted against the plan) */
  liveAds: number;
}

/** GET /advertisers/me/cards */
export interface Cards {
  defaultId: string | null;
  cards: { id: string; brand: string; last4: string; expMonth: number | null; expYear: number | null; label: string; isDefault: boolean }[];
}

/** GET /advertisers/me/invoices — LegalForum's own tax invoices and credit notes */
export interface OwnInvoice {
  id: string;
  /** null while unpaid */
  number: string | null;
  type: 'invoice' | 'credit_note';
  status: 'open' | 'paid' | 'void' | 'credited' | 'issued';
  reason: string;
  description: string;
  issueDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  subtotal: number;
  vatAmount: number;
  total: number;
  paidAt: string | null;
  paidWith: string | null;
  creditFor: string | null;
  failed: boolean;
  lastError: string | null;
}
