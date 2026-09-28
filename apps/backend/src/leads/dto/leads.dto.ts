import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

/** Public subscribe body — accepted from the marketing site form. */
export class SubscribeLeadDto {
  @ApiProperty({ example: 'darshan@example.com' })
  @IsEmail()
  @Length(3, 254)
  email: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  name?: string;

  @ApiPropertyOptional({ example: 'website' })
  @IsOptional()
  @IsString()
  @Length(1, 60)
  source?: string;

  @ApiPropertyOptional({ type: [String], example: ['ref:dubai-oct-2026'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  tags?: string[];
}

/** Body posted from the unsubscribe page (reason is optional). */
export class UnsubscribeReasonDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  reason?: string;
}

/** Admin filters + pagination for the leads list. */
export class AdminLeadQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 25;

  @ApiPropertyOptional({ description: 'true = currently subscribed only, false = unsubscribed only.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  subscribed?: boolean;

  @ApiPropertyOptional({ description: 'Match a single tag exactly.' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  tag?: string;

  @ApiPropertyOptional({ description: 'Case-insensitive substring across email and name.' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  q?: string;
}

/** Body for the "send test to me" preview endpoint. */
export class BroadcastTestDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @Length(1, 200)
  subject: string;

  @ApiProperty({ maxLength: 20_000 })
  @IsString()
  @Length(1, 20_000)
  textBody: string;

  @ApiPropertyOptional({ maxLength: 100_000 })
  @IsOptional()
  @IsString()
  @Length(0, 100_000)
  htmlBody?: string;
}

/** Body for the full broadcast — same shape plus optional tag filter. */
export class BroadcastDto extends BroadcastTestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 120)
  tagFilter?: string;
}
