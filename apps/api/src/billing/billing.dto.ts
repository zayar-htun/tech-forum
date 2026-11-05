import { IsInt, IsString, Matches, Max, Min } from 'class-validator';
import { MAX_TOP_UP, MIN_TOP_UP } from './billing-rules';

export class TopUpDto {
  /** Whole AED, before VAT */
  @IsInt({ message: 'Enter a whole amount in AED' })
  @Min(MIN_TOP_UP, { message: `The minimum top-up is AED ${MIN_TOP_UP}` })
  @Max(MAX_TOP_UP, { message: `The maximum top-up is AED ${MAX_TOP_UP.toLocaleString('en-US')}` })
  amount: number;
}

export class ConfirmTopUpDto {
  /** The cs_… id Stripe puts in the return URL */
  @IsString()
  @Matches(/^cs_[A-Za-z0-9_]+$/, { message: 'Invalid checkout session' })
  sessionId: string;
}
