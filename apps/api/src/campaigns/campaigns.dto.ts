import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { KEY_PATTERN } from '../storage/media-rules';
import { billingMode } from '../billing/plans.service';
import { CTA_KEYS, EMIRATE_KEYS, LIMITS, MAX_DAILY_BUDGET, MIN_DAILY_BUDGET, OBJECTIVE_KEYS, PLACEMENT_KEYS } from './campaign-options';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** With monthly plans, goal / bid / budget are dropped before checking (an older page may still send them). */
const walletOnly = ({ value }: { value: unknown }) => (billingMode() === 'plans' ? undefined : value);

/** The ad people see */
export class AdCreativeDto {
  @Transform(trim)
  @IsString()
  @Length(2, LIMITS.businessName, { message: `Business name must be 2 to ${LIMITS.businessName} characters` })
  businessName: string;

  @Transform(trim)
  @IsString()
  @Length(5, LIMITS.headline, { message: `Headline must be 5 to ${LIMITS.headline} characters` })
  headline: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(LIMITS.text, { message: `Ad text can be up to ${LIMITS.text} characters` })
  text?: string | null;

  @Transform(trim)
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'Enter the full website link, starting with https://' })
  @MaxLength(500)
  linkUrl: string;

  @IsIn(CTA_KEYS, { message: 'Choose a button' })
  cta: string;

  /** Upload key from POST /uploads/presign (null = no image) */
  @IsOptional()
  @Matches(KEY_PATTERN, { message: 'Invalid image' })
  imageKey?: string | null;

  @IsOptional()
  @Matches(KEY_PATTERN, { message: 'Invalid logo' })
  logoKey?: string | null;
}

/** Create or edit a campaign with its ad */
export class CampaignDto {
  @Transform(trim)
  @IsString()
  @Length(3, LIMITS.name, { message: `Campaign name must be 3 to ${LIMITS.name} characters` })
  name: string;

  // ----- pay-per-click wallet only (ADS_BILLING="wallet"). With monthly plans these are not needed and are ignored. -----

  @IsOptional()
  @Transform(walletOnly)
  @IsIn(OBJECTIVE_KEYS, { message: 'Choose a goal' })
  objective?: 'traffic' | 'awareness';

  /** AED per click (traffic) or per 1,000 views (awareness); min/max checked in the service */
  @IsOptional()
  @Transform(walletOnly)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter a bid in AED' })
  bid?: number;

  @IsOptional()
  @Transform(walletOnly)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter a daily budget in AED' })
  @Min(MIN_DAILY_BUDGET, { message: `The minimum daily budget is AED ${MIN_DAILY_BUDGET}` })
  @Max(MAX_DAILY_BUDGET)
  dailyBudget?: number;

  /** Optional limit for the whole campaign */
  @IsOptional()
  @Transform(walletOnly)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Max(10_000_000)
  totalBudget?: number | null;

  /** YYYY-MM-DD (UAE time) */
  @Matches(DATE, { message: 'Choose a start date' })
  startDate: string;

  /** YYYY-MM-DD, or null to run until paused */
  @IsOptional()
  @Matches(DATE, { message: 'Choose an end date' })
  endDate?: string | null;

  /** Category slugs; empty = all topics */
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  targetCategories: string[];

  /** empty = all of the UAE */
  @IsArray()
  @IsIn(EMIRATE_KEYS, { each: true })
  targetEmirates: string[];

  /** empty = all languages */
  @IsArray()
  @IsIn(['en', 'ar'], { each: true })
  targetLanguages: ('en' | 'ar')[];

  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one place to show your ad' })
  @IsIn(PLACEMENT_KEYS, { each: true })
  placements: string[];

  @ValidateNested()
  @Type(() => AdCreativeDto)
  ad: AdCreativeDto;

  /** true = send for review, false = save as draft */
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class RejectCampaignDto {
  @Transform(trim)
  @IsString()
  @Length(3, 300, { message: 'Write a short reason (3 to 300 characters)' })
  reason: string;
}
