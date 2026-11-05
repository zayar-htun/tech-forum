// Shapes returned by the NestJS API.

export type BodyBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'code'; code: string; language?: string; filename?: string };

export type Role = 'user' | 'lawyer' | 'moderator' | 'admin' | 'advertiser';

export interface PublicUser {
  id: string;
  name: string;
  role: Role;
  verified: boolean;
  /** profile photo, or null to show initials */
  avatarUrl: string | null;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  questionCount: number;
}

/** A reusable question label. */
export interface Tag {
  id: string;
  slug: string;
  name: string;
  nameAr: string | null;
}

/** An image or video attached to a post */
export interface Media {
  id: string;
  url: string;
  type: 'image' | 'video';
  mimeType: string;
}

export interface QuestionSummary {
  id: string;
  title: string;
  excerpt: string;
  category: { slug: string; name: string } | null;
  tags: Tag[];
  jurisdiction: string;
  author: PublicUser | null; // null = anonymous
  anonymous: boolean;
  score: number;
  answerCount: number;
  hasLawyerAnswer: boolean;
  hasAcceptedAnswer: boolean;
  media: Media[];
  createdAt: string;
}

export interface Answer {
  id: string;
  /** null = top-level answer, otherwise the id of the answer/reply this replies to */
  parentId: string | null;
  body: string;
  bodyBlocks: BodyBlock[] | null;
  author: PublicUser | null;
  score: number;
  accepted: boolean;
  createdAt: string;
}

export interface QuestionDetail extends QuestionSummary {
  body: string;
  bodyBlocks: BodyBlock[] | null;
  answers: Answer[];
}

export interface ViewerState {
  isAuthor: boolean;
  questionVote: number;
  answerVotes: Record<string, number>;
}

/** GET /users/me — the profile page */
export interface Profile extends PublicUser {
  email: string;
  phone: string | null;
  city: string | null;
  createdAt: string;
  signInWithGoogle: boolean;
  /** null = never applied for the lawyer badge */
  lawyer: {
    status: 'pending' | 'approved' | 'rejected';
    licenseNumber: string | null;
    licenseAuthority: string | null;
    firmName: string | null;
    yearsExperience: number | null;
    practiceAreas: string[];
    appliedAt: string;
    updatedAt: string;
    rejectionReason: string | null;
  } | null;
}

export type NotificationType =
  | 'new_answer'
  | 'new_reply'
  | 'best_answer'
  | 'like'
  | 'lawyer_approved'
  | 'lawyer_rejected'
  | 'campaign_approved'
  | 'campaign_rejected'
  | 'low_balance'
  | 'payment_received'
  | 'advertiser_approved'
  | 'advertiser_rejected'
  | 'plan_started'
  | 'plan_payment_failed'
  | 'plan_ended';

/** GET /notifications */
export interface NotificationItem {
  id: string;
  type: NotificationType;
  text: string;
  /** Where clicking it goes, e.g. /questions/…#answer-… */
  link: string;
  actor: PublicUser | null;
  count: number;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  /** pass as ?before= to load older ones; null = no more */
  nextBefore: string | null;
}

/** GET /notifications/settings */
export interface NotificationSetting {
  type: NotificationType;
  label: string;
  audience: 'everyone' | 'lawyer-applicant' | 'advertiser' | 'advertiser-applicant';
  locked: boolean;
  inApp: boolean;
  email: boolean;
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

/** GET /advertisers/pending (admin) */
export interface PendingAdvertiser extends Advertiser {
  user: { id: string; name: string; email: string };
}

/** GET /users/pending-lawyers (admin) */
export interface PendingLawyer extends PublicUser {
  email: string;
  phone: string | null;
  profile: {
    licenseNumber: string | null;
    licenseAuthority: string | null;
    firmName: string | null;
    yearsExperience: number | null;
    practiceAreas: string[];
    updatedAt: string;
  };
}

/** GET /campaigns/review/pending (admin) */
export interface PendingCampaign {
  id: string;
  name: string;
  objectiveLabel: string;
  pricingType: 'cpc' | 'cpm';
  bid: number;
  dailyBudget: number;
  totalBudget: number | null;
  startDate: string;
  endDate: string | null;
  targetCategories: string[];
  targetEmirates: string[];
  targetLanguages: string[];
  placements: string[];
  submittedAt: string;
  ad: {
    businessName: string;
    headline: string;
    text: string | null;
    linkUrl: string;
    ctaLabel: string;
    imageUrl: string | null;
    logoUrl: string | null;
  } | null;
  advertiser: { userId: string; companyName: string; website: string | null; contactName: string; contactPhone: string; balance: number };
}
