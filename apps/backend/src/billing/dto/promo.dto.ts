import { ApiProperty } from '@nestjs/swagger';
import { PlanTier, PromoCode } from '@prisma/client';
import type { PromoBatchCode, PromoBatchSummary } from '../promo.service';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Longest timed promo grant; longer offers use the lifetime option. */
export const MAX_PROMO_MONTHS = 120;

/** Merchant redeems a code. */
export class RedeemRequestDto {
  @ApiProperty({ example: 'FOUNDERS' })
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  code: string;
}

/** What a code unlocks, shown on the public redeem page before sign-in. */
export class RedeemPreviewDto {
  @ApiProperty({ enum: ['LIFETIME_DEAL', 'PROMO'], description: 'Lifetime-deal (AppSumo) code or a promo code' })
  kind: 'LIFETIME_DEAL' | 'PROMO';

  @ApiProperty({ enum: ['STARTER', 'GROWTH', 'PRO'], description: 'Plan granted (for a first lifetime-deal code)' })
  tier: PlanTier;

  @ApiProperty({ nullable: true, type: Number, description: 'Free months; null = lifetime' })
  freeMonths: number | null;

  @ApiProperty({ description: 'More codes of this kind raise the plan' })
  stackable: boolean;
}

/** Admin creates a promo code. */
export class CreatePromoCodeDto {
  @ApiProperty({ example: 'FOUNDERS', description: 'Case-insensitive; stored uppercase' })
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  code: string;

  @ApiProperty({ enum: ['STARTER', 'GROWTH', 'PRO'], default: 'GROWTH' })
  @IsIn(['STARTER', 'GROWTH', 'PRO'])
  tier: Exclude<PlanTier, 'FREE'>;

  @ApiProperty({
    example: 6,
    nullable: true,
    type: Number,
    description: 'Length of the free grant in months (1–120); null = lifetime, never expires',
  })
  @ValidateIf((o) => o.freeMonths !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_PROMO_MONTHS)
  freeMonths: number | null;

  @ApiProperty({ example: 30, description: 'Total redemptions allowed' })
  @IsInt()
  @Min(1)
  @Max(100000)
  maxRedemptions: number;

  @ApiProperty({ required: false, description: 'Optional ISO date after which the code stops working' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

export class SetPromoActiveDto {
  @ApiProperty()
  @IsBoolean()
  active: boolean;
}

export class PromoCodeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty({ enum: ['FREE', 'STARTER', 'GROWTH', 'PRO'] }) tier: PlanTier;
  @ApiProperty({ nullable: true, type: Number, description: 'null = lifetime' }) freeMonths: number | null;
  @ApiProperty() maxRedemptions: number;
  @ApiProperty() redeemedCount: number;
  @ApiProperty() active: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) expiresAt: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;

  static from(p: PromoCode): PromoCodeDto {
    return {
      id: p.id,
      code: p.code,
      tier: p.tier,
      freeMonths: p.freeMonths,
      maxRedemptions: p.maxRedemptions,
      redeemedCount: p.redeemedCount,
      active: p.active,
      expiresAt: p.expiresAt,
      createdAt: p.createdAt,
    };
  }
}

// ── Promo code batches ("multiple codes") ─────────────────────────────────

/** Admin generates a batch of unique one-use promo codes. */
export class CreatePromoBatchDto {
  @ApiProperty({ example: 'Diwali influencers', description: 'Name for this batch' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  label: string;

  @ApiProperty({
    required: false,
    example: 'DIWALI',
    description: 'First block of every code (2–12 letters/numbers); derived from the name if blank',
  })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  prefix?: string;

  @ApiProperty({ example: 50, description: 'How many unique codes to create (each works once)' })
  @IsInt()
  @Min(1)
  @Max(5000)
  count: number;

  @ApiProperty({ enum: ['STARTER', 'GROWTH', 'PRO'], default: 'GROWTH' })
  @IsIn(['STARTER', 'GROWTH', 'PRO'])
  tier: Exclude<PlanTier, 'FREE'>;

  @ApiProperty({
    example: 3,
    nullable: true,
    type: Number,
    description: 'Length of the free grant in months (1–120); null = lifetime, never expires',
  })
  @ValidateIf((o) => o.freeMonths !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_PROMO_MONTHS)
  freeMonths: number | null;

  @ApiProperty({ required: false, description: 'Optional ISO date after which the codes stop working' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

export class PromoBatchDto {
  @ApiProperty() id: string;
  @ApiProperty() label: string;
  @ApiProperty() prefix: string;
  @ApiProperty({ enum: ['FREE', 'STARTER', 'GROWTH', 'PRO'] }) tier: PlanTier;
  @ApiProperty({ nullable: true, type: Number, description: 'null = lifetime' }) freeMonths: number | null;
  @ApiProperty() codeCount: number;
  @ApiProperty({ description: 'Codes already redeemed' }) redeemedCount: number;
  @ApiProperty({ description: 'Codes currently switched on' }) activeCount: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) expiresAt: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;

  static from(s: PromoBatchSummary): PromoBatchDto {
    return {
      id: s.batch.id,
      label: s.batch.label,
      prefix: s.batch.prefix,
      tier: s.batch.tier,
      freeMonths: s.batch.freeMonths,
      codeCount: s.batch.codeCount,
      redeemedCount: s.redeemedCount,
      activeCount: s.activeCount,
      expiresAt: s.batch.expiresAt,
      createdAt: s.batch.createdAt,
    };
  }
}

export class CreatePromoBatchResponseDto {
  @ApiProperty({ type: PromoBatchDto }) batch: PromoBatchDto;
  @ApiProperty({ type: String, isArray: true }) codes: string[];
}

export class PromoBatchCodeDto implements PromoBatchCode {
  @ApiProperty() code: string;
  @ApiProperty() active: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) redeemedAt: Date | null;
  @ApiProperty({ nullable: true, type: String }) businessName: string | null;
}

export class PromoBatchCodesDto {
  @ApiProperty({ type: PromoBatchDto }) batch: PromoBatchDto;
  @ApiProperty({ type: PromoBatchCodeDto, isArray: true }) codes: PromoBatchCodeDto[];
}

// ── Lifetime (AppSumo) codes ────────────────────────────────────────────────

/** Admin mints a batch of single-use lifetime codes. */
export class GenerateLifetimeCodesDto {
  @ApiProperty({ example: 1000, description: 'How many codes to mint (AppSumo needs 1,000–10,000)' })
  @IsInt()
  @Min(1)
  @Max(10000)
  count: number;

  @ApiProperty({ required: false, example: 'appsumo-2026-11', description: 'Label for this batch' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  batch?: string;
}

export class GenerateLifetimeCodesResponseDto {
  @ApiProperty() batch: string;
  @ApiProperty({ type: String, isArray: true }) codes: string[];
}

/** Admin revokes codes AppSumo reports as refunded. */
export class RevokeLifetimeCodesDto {
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  codes: string[];
}

export class RevokeLifetimeCodeResultDto {
  @ApiProperty() code: string;
  @ApiProperty({ enum: ['revoked', 'already_revoked', 'not_found'] })
  status: 'revoked' | 'already_revoked' | 'not_found';
  @ApiProperty({ nullable: true, type: String }) businessId: string | null;
  @ApiProperty({ nullable: true, enum: ['FREE', 'STARTER', 'GROWTH', 'PRO'] }) newTier: PlanTier | null;
}

export class LifetimeCodeSummaryDto {
  @ApiProperty() total: number;
  @ApiProperty() redeemed: number;
  @ApiProperty() revoked: number;
  @ApiProperty() available: number;
}

export class LifetimeBatchDto {
  @ApiProperty() batch: string;
  @ApiProperty() total: number;
  @ApiProperty() redeemed: number;
  @ApiProperty() revoked: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
}

export class LifetimeBatchCodeDto {
  @ApiProperty() code: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) redeemedAt: Date | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) revokedAt: Date | null;
  @ApiProperty({ nullable: true, type: String }) businessName: string | null;
}
