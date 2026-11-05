import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const toEmail = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

/** Step 1: send a code to this email. */
export class RequestOtpDto {
  @Transform(toEmail)
  @IsEmail({}, { message: 'Please enter a valid email address' })
  @MaxLength(254)
  email: string;
}

/** Step 2: check the code; log in, or create the account when signing up. */
export class VerifyOtpDto {
  @Transform(toEmail)
  @IsEmail()
  email: string;

  @Matches(/^\d{6}$/, { message: 'The code is 6 digits' })
  code: string;

  /** 'signup' creates the account if it doesn't exist; 'login' requires an existing account. */
  @IsIn(['signup', 'login'])
  mode: 'signup' | 'login';

  /** Required when signing up */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsIn(['user', 'lawyer'])
  role?: 'user' | 'lawyer';
}

/** The credential (ID token) from the Google Sign-In button. */
export class GoogleAuthDto {
  @IsString()
  @MinLength(20)
  credential: string;

  /** Only used when this Google sign-in creates a new account */
  @IsOptional()
  @IsIn(['user', 'lawyer'])
  role?: 'user' | 'lawyer';
}
