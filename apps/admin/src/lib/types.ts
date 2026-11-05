export interface Overview {
  todo: { pendingAds: number; pendingAdvertisers: number; pendingLawyers: number; pastDuePlans: number };
  forum: { users: number; newUsersThisMonth: number; questions: number; answers: number };
  ads: { liveCampaigns: number; activePlans: number };
  revenue: { currency: string; month: string; gross: number; credits: number; net: number };
  admins: number;
}

export interface Member {
  id: string;
  name: string;
  displayName: string | null;
  email: string;
  role: 'user' | 'lawyer' | 'moderator' | 'admin' | 'advertiser';
  status: 'active' | 'suspended' | 'banned';
  avatarUrl: string | null;
  reputation: number;
  lastLoginAt: string | null;
  createdAt: string;
  lawyerStatus: 'pending' | 'approved' | 'rejected' | null;
  questions: number;
  answers: number;
}

export interface Page<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

/** GET /advertisers/pending */
export interface PendingAdvertiser {
  userId: string;
  companyName: string;
  businessTypeLabel: string;
  contactName: string;
  contactTitle: string | null;
  contactPhone: string;
  tradeLicenseNumber: string;
  tradeLicenseAuthority: string;
  website: string | null;
  billingEmail: string;
  vatNumber: string | null;
  monthlyBudgetLabel: string | null;
  message: string | null;
  appliedAt: string;
  user: { id: string; name: string; email: string };
}

/** GET /users/pending-lawyers */
export interface PendingLawyer {
  id: string;
  name: string;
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

/** GET /campaigns/review/pending */
export interface PendingCampaign {
  id: string;
  name: string;
  objectiveLabel: string;
  pricingType: 'cpc' | 'cpm';
  bid: number | null;
  dailyBudget: number | null;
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
