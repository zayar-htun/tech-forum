import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested } from 'class-validator';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

/** A file already uploaded with POST /uploads/presign. */
export class MediaRefDto {
  @IsString()
  @MaxLength(200)
  key: string;
}

export class CreateQuestionDto {
  @IsString()
  @MinLength(10)
  @MaxLength(150)
  title: string;

  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  body: string;

  @IsOptional()
  @IsString()
  categorySlug?: string;

  /** A new category name, as an alternative to an existing category slug. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  categoryName?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  jurisdiction: string;

  @IsOptional()
  @IsBoolean()
  anonymous?: boolean;

  /** Existing or new tag names; matching slugs reuse the same tag. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(50, { each: true })
  tags?: string[];

  /** Up to 5 images/videos, in the order they should be shown */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5, { message: 'You can attach up to 5 files' })
  @ValidateNested({ each: true })
  @Type(() => MediaRefDto)
  media?: MediaRefDto[];
}

export class CreateAnswerDto {
  /** Answers need at least 10 characters; replies can be short (min 2). Checked in the service. */
  @IsString()
  @MinLength(2)
  @MaxLength(5000)
  body: string;

  /** Leave empty for a top-level answer. Set it to reply to an answer or another reply. */
  @IsOptional()
  @IsString()
  parentId?: string;
}

export class VoteDto {
  /** 1 = like, 0 = remove like. (Down-votes are not used: the site has a Like button.) */
  @IsIn([1, 0], { message: 'value must be 1 (like) or 0 (unlike)' })
  value: 1 | 0;
}

export class ListQuestionsQuery {
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(['newest', 'top', 'unanswered'])
  sort?: 'newest' | 'top' | 'unanswered';

  /** 20 questions per page, starting at 1 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;
}
