import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsHexColor, IsOptional, IsString, Length, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateBusinessDto {
  @ApiProperty({ example: 'Brew & Bean Coffee' })
  @IsString()
  @Transform(trim)
  @Length(2, 80)
  name: string;

  @ApiPropertyOptional({ example: '12 MG Road, Indiranagar, Bengaluru 560038' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(200)
  address?: string;

  @ApiPropertyOptional({ example: '+91 80 4123 4567', description: 'Display phone for the business' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(20)
  phone?: string;
}

export class UpdateBusinessDto extends PartialType(CreateBusinessDto) {
  @ApiPropertyOptional({
    example: 'Brew Rewards',
    description:
      "White-label brand name shown to customers instead of 'Stamposa'. Only takes effect on " +
      "plans that include white-label; '' clears it.",
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value))
  @IsString()
  @MaxLength(40)
  brandName?: string | null;

  @ApiPropertyOptional({ example: '#4F46E5', description: 'Applied to the card and join page' })
  @IsOptional()
  @IsHexColor({ message: 'Pick a colour in #RRGGBB form.' })
  brandColor?: string;

  @ApiPropertyOptional({ example: '☕', description: 'Default stamp emoji; \'\' clears it' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value))
  @IsString()
  @MaxLength(8)
  stampIcon?: string | null;

  @ApiPropertyOptional({ example: '🎁', description: 'Default reward emoji; \'\' clears it' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value))
  @IsString()
  @MaxLength(8)
  rewardIcon?: string | null;

  @ApiPropertyOptional({ description: 'Tint the card image with the colour, or show image + scrim only' })
  @IsOptional()
  @IsBoolean()
  cardImageTint?: boolean;

  @ApiPropertyOptional({ example: 'cafe' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(40)
  category?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', description: 'Drives what "today" means in reports' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({
    example: 'https://g.page/r/CaBcDeFgHiJkL/review',
    description:
      'Google review link shown on customer cards. Accepts a g.page / Maps share link, ' +
      'a search.google.com/local/writereview URL, or a bare Place ID; \'\' clears it',
  })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(400)
  googleReviewUrl?: string | null;

  @ApiPropertyOptional({ description: 'Wording customers agree to when enrolling' })
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MaxLength(600)
  consentText?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() notifyDailySummary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() notifyWeeklyDigest?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() notifyStaffInactive?: boolean;
}

export class QrQueryDto {
  @ApiPropertyOptional({ default: 512, description: 'Pixel width of the QR image (128–2048)' })
  @IsOptional()
  size?: string;
}
