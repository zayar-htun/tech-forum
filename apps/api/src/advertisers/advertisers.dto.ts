import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { BUSINESS_TYPES, MONTHLY_BUDGETS } from './advertiser-options';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value);
const PHONE = /^\+?[0-9][0-9 -]{6,18}$/;

/** POST /advertisers/me/application */
export class AdvertiserApplicationDto {
  // ----- company -----
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120)
  companyName: string;

  @IsIn(Object.keys(BUSINESS_TYPES), { message: 'Choose a business type' })
  businessType: string;

  @IsOptional() @Transform(emptyToUndefined)
  @IsUrl({ require_protocol: false }, { message: 'Enter a valid website, e.g. www.example.com' }) @MaxLength(200)
  website?: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(60)
  tradeLicenseNumber: string;

  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120)
  tradeLicenseAuthority: string;

  // ----- contact person -----
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80)
  contactName: string;

  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(80)
  contactTitle?: string;

  @Transform(trim) @Matches(PHONE, { message: 'Enter a valid phone number, e.g. +971 50 123 4567' })
  contactPhone: string;

  // ----- billing -----
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Enter a valid billing email' })
  billingEmail: string;

  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(300)
  billingAddress?: string;

  /** UAE Tax Registration Number: 15 digits */
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s/g, '') || undefined : value))
  @Matches(/^\d{15}$/, { message: 'A UAE TRN has 15 digits' })
  vatNumber?: string;

  // ----- plans -----
  @IsOptional() @IsIn(Object.keys(MONTHLY_BUDGETS))
  monthlyBudget?: string;

  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(1000)
  message?: string;
}

export class RejectAdvertiserDto {
  @IsString() @MinLength(3) @MaxLength(300)
  reason: string;
}