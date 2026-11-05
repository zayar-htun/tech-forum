// Money rules for advertiser top-ups. All amounts are in AED.

/** UAE VAT, added on top of the top-up amount. Change with ADS_VAT_PERCENT in .env (0 = no VAT). */
export const VAT_PERCENT = Number(process.env.ADS_VAT_PERCENT ?? 5);

export const MIN_TOP_UP = 100;
export const MAX_TOP_UP = 100_000;

/** Quick-pick buttons on the billing page */
export const TOP_UP_PRESETS = [500, 1000, 2500, 5000];

/** AED → fils (Stripe works in the smallest unit: 1 AED = 100 fils) */
export const toFils = (aed: number) => Math.round(aed * 100);
export const fromFils = (fils: number) => fils / 100;

/** VAT for an amount, rounded to the nearest fils */
export const vatFor = (aed: number) => fromFils(Math.round((toFils(aed) * VAT_PERCENT) / 100));

/** "AED 1,050.00" */
export const aed = (n: number) =>
  `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
