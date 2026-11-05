// Choices and limits for the "Create ad" form. Change prices and lists here.

export const OBJECTIVES = {
  traffic: {
    label: 'Website traffic',
    description: 'Get people to visit your website. You pay only when someone clicks your ad.',
    pricingType: 'cpc' as const,
    bidLabel: 'Max cost per click',
    minBid: 1,
    suggestedBid: 3,
  },
  awareness: {
    label: 'Brand awareness',
    description: 'Show your business to as many people as possible. You pay per 1,000 views.',
    pricingType: 'cpm' as const,
    bidLabel: 'Max cost per 1,000 views',
    minBid: 10,
    suggestedBid: 25,
  },
};
export type Objective = keyof typeof OBJECTIVES;
export const OBJECTIVE_KEYS = Object.keys(OBJECTIVES) as Objective[];
export const MAX_BID = 500;

export const MIN_DAILY_BUDGET = 20;
export const MAX_DAILY_BUDGET = 100_000;

/** Where ads can show on the forum */
export const PLACEMENTS = {
  question_list_inline: { label: 'Question feed', description: 'Between questions on the home page and topic pages' },
  question_page: { label: 'Question pages', description: 'Next to the answers when someone reads a question' },
} as const;
export const PLACEMENT_KEYS = Object.keys(PLACEMENTS) as (keyof typeof PLACEMENTS)[];

export const EMIRATES: Record<string, string> = {
  abu_dhabi: 'Abu Dhabi',
  dubai: 'Dubai',
  sharjah: 'Sharjah',
  ajman: 'Ajman',
  umm_al_quwain: 'Umm Al Quwain',
  ras_al_khaimah: 'Ras Al Khaimah',
  fujairah: 'Fujairah',
};
export const EMIRATE_KEYS = Object.keys(EMIRATES);

export const LANGUAGES: Record<string, string> = { en: 'English', ar: 'Arabic' };

/** Button on the ad */
export const CTAS: Record<string, string> = {
  learn_more: 'Learn more',
  book_consultation: 'Book a consultation',
  contact_us: 'Contact us',
  call_now: 'Call now',
  get_quote: 'Get a quote',
  book_now: 'Book now',
  apply_now: 'Apply now',
  sign_up: 'Sign up',
  shop_now: 'Shop now',
};
export const CTA_KEYS = Object.keys(CTAS);

export const LIMITS = { name: 80, businessName: 40, headline: 65, text: 150 };
