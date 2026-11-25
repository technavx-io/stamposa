import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const PAYMENT_METHODS = ['CASH', 'CARD', 'UPI', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// ── Merchant: settings, menu, tables ──────────────────────────────────────

export class UpdateOrderingSettingsDto {
  @ApiPropertyOptional({ description: 'Guests can order from table QR codes' })
  @IsOptional()
  @IsBoolean()
  orderingEnabled?: boolean;

  @ApiPropertyOptional({ example: 'INR' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'Currency must be a 3-letter code such as INR.' })
  currencyCode?: string;

  @ApiPropertyOptional({ example: 500, description: 'Tax in basis points (500 = 5%)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000)
  orderTaxBps?: number;
}

export class CategoryDto {
  @ApiProperty({ example: 'Hot drinks' })
  @IsString()
  @Transform(trim)
  @Length(1, 60)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

export class MenuItemDto {
  @ApiProperty({ example: 'Masala chai' })
  @IsString()
  @Transform(trim)
  @Length(1, 80)
  name: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(500)
  description?: string | null;

  @ApiProperty({ example: 12000, description: 'Price in minor units (paise)' })
  @IsInt()
  @Min(0)
  @Max(100_000_00)
  priceMinor: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Boolean })
  @IsOptional()
  @IsBoolean()
  isVeg?: boolean | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ description: "Chef's pick" })
  @IsOptional()
  @IsBoolean()
  isRecommended?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

export class UpdateMenuItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 80)
  name?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_00)
  priceMinor?: number;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Boolean })
  @IsOptional()
  @IsBoolean()
  isVeg?: boolean | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRecommended?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}

export class TableDto {
  @ApiProperty({ example: 'T4' })
  @IsString()
  @Transform(trim)
  @Length(1, 30)
  label: string;
}

export class UpdateTableDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(trim)
  @Length(1, 30)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ── Guest (public, by table token) ────────────────────────────────────────

export class CartLineDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(40)
  menuItemId: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity: number;

  @ApiPropertyOptional({ example: 'Less sugar' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(120)
  note?: string;
}

export class PlaceOrderDto {
  @ApiProperty({ type: CartLineDto, isArray: true })
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  @ArrayMinSize(1, { message: 'Add at least one dish.' })
  @ArrayMaxSize(40)
  items: CartLineDto[];

  @ApiPropertyOptional({ example: 'Please bring everything together' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(200)
  note?: string;
}

export class AskQuestionDto {
  @ApiProperty({ example: 'Is the paneer tikka very spicy?' })
  @IsString()
  @Transform(trim)
  @Length(2, 300)
  question: string;

  @ApiPropertyOptional({ description: 'The dish the question is about' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  menuItemId?: string;

  @ApiPropertyOptional({ description: 'Send to a person instead of the assistant' })
  @IsOptional()
  @IsBoolean()
  wantsStaff?: boolean;
}

// ── Counter board (staff + owner) ─────────────────────────────────────────

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsIn(Object.values(OrderStatus))
  status: OrderStatus;

  @ApiPropertyOptional({ description: 'Shown to the guest when cancelling' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(200)
  reason?: string;
}

export class SettleBillDto {
  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  paymentMethod: PaymentMethod;
}

export class AnswerQuestionDto {
  @ApiProperty()
  @IsString()
  @Transform(trim)
  @Length(1, 1000)
  answer: string;
}
