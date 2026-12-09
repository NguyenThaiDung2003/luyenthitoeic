import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ExplanationStatus } from '../generated/prisma/client.js';

export class ListExplanationsQuery {
  @IsOptional()
  @IsEnum(ExplanationStatus)
  status?: ExplanationStatus;

  @IsOptional()
  @IsUUID()
  topicId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}

export class ExplanationContentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  whyCorrect: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  whyWrong: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  keyPoint: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  similarExample: string;
}

export class UpdateExplanationDto {
  @ValidateNested()
  @Type(() => ExplanationContentDto)
  content: ExplanationContentDto;
}
