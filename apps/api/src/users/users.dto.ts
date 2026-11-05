import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { KEY_PATTERN } from '../storage/media-rules';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Phone: digits, spaces, dashes, optional leading +. e.g. +971 50 123 4567 */
const PHONE = /^\+?[0-9][0-9 -]{6,18}$/;

/** PATCH /users/me — change your own details. Send only the fields you want to change. */
export class UpdateProfileDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  /** Empty string = remove the phone number */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(new RegExp(`^$|${PHONE.source}`), { message: 'Enter a valid phone number, e.g. +971 50 123 4567' })
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  city?: string;
}

/** POST /users/me/lawyer-application — apply for the Verified Lawyer badge. */
export class LawyerApplicationDto {
  /** Our team calls this number to verify */
  @Transform(trim)
  @Matches(PHONE, { message: 'Enter a valid phone number, e.g. +971 50 123 4567' })
  phone: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  licenseNumber: string;

  /** e.g. "Dubai Legal Affairs Department" */
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  licenseAuthority: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  firmName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(70)
  yearsExperience?: number;

  /** Category slugs, e.g. ["employment", "property"] */
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one practice area' })
  @ArrayMaxSize(10)
  @IsString({ each: true })
  practiceAreas: string[];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  message?: string;
}

/** PUT /users/me/avatar */
export class AvatarDto {
  @Matches(KEY_PATTERN, { message: 'Invalid image' })
  key: string;
}
