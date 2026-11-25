import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Patch,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Business, Merchant } from '@prisma/client';
import { AuditActorType, PlatformAdmin } from '@prisma/client';
import { Public, CurrentMerchant, Roles } from '../auth/decorators/auth.decorators';
import {
  AdminRoute,
  CurrentAdmin,
  RequestContext,
  RequireCapability,
} from '../admin/decorators/admin.decorators';
import { AuditService } from '../audit/audit.service';
import { requireBusiness } from '../businesses/business.util';
import { ALL_PLANS } from './plans';
import {
  CheckoutRequestDto,
  CheckoutResponseDto,
  PlanDto,
  SubscriptionStateDto,
  toPlanDto,
} from './dto/subscription.dto';
import {
  CreatePromoBatchDto,
  CreatePromoBatchResponseDto,
  CreatePromoCodeDto,
  GenerateLifetimeCodesDto,
  GenerateLifetimeCodesResponseDto,
  LifetimeBatchCodeDto,
  LifetimeBatchDto,
  LifetimeCodeSummaryDto,
  PromoBatchCodesDto,
  PromoBatchDto,
  PromoCodeDto,
  RedeemPreviewDto,
  RedeemRequestDto,
  RevokeLifetimeCodeResultDto,
  RevokeLifetimeCodesDto,
  SetPromoActiveDto,
} from './dto/promo.dto';
import { DodoWebhookEvent, SubscriptionService } from './subscription.service';
import { DodoService } from './dodo.service';
import { PromoService } from './promo.service';
import { LifetimeCodeService } from './lifetime-code.service';

type MerchantWithBusiness = Merchant & { business: Business | null };

/** The public pricing catalog — powers the marketing pricing page. */
@ApiTags('Public')
@Controller('public/plans')
export class PublicPlansController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'All subscription plans with prices, limits and features' })
  @ApiOkResponse({ type: PlanDto, isArray: true })
  list(): PlanDto[] {
    return ALL_PLANS.map(toPlanDto);
  }
}

/**
 * Lets the public redeem page (stamposa.com/redeem) show what a code unlocks
 * before the buyer signs up. Claiming still happens through the signed-in
 * merchant/subscription/redeem route. Tightly throttled against guessing.
 */
@ApiTags('Public')
@Controller('public/redeem')
export class PublicRedeemController {
  constructor(
    private readonly promo: PromoService,
    private readonly lifetime: LifetimeCodeService,
  ) {}

  @Public()
  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Check a promo or lifetime-deal code without claiming it' })
  @ApiOkResponse({ type: RedeemPreviewDto })
  async check(@Body() body: RedeemRequestDto): Promise<RedeemPreviewDto> {
    if (await this.lifetime.exists(body.code)) {
      const { tier } = await this.lifetime.preview(body.code);
      return { kind: 'LIFETIME_DEAL', tier, freeMonths: null, stackable: true };
    }
    const { tier, freeMonths } = await this.promo.preview(body.code);
    return { kind: 'PROMO', tier, freeMonths, stackable: false };
  }
}

/** The signed-in merchant's own subscription state and checkout. */
@ApiTags('Merchant · Billing')
@ApiBearerAuth()
@Roles('MERCHANT')
@Controller('merchant/subscription')
export class MerchantSubscriptionController {
  constructor(
    private readonly subscriptions: SubscriptionService,
    private readonly promo: PromoService,
    private readonly lifetime: LifetimeCodeService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Current plan, trial state and what the tenant is entitled to' })
  @ApiOkResponse({ type: SubscriptionStateDto })
  state(@CurrentMerchant() merchant: MerchantWithBusiness): Promise<SubscriptionStateDto> {
    return this.subscriptions.stateFor(requireBusiness(merchant.business).id);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Start a hosted checkout for a paid plan; returns the redirect URL' })
  @ApiOkResponse({ type: CheckoutResponseDto })
  checkout(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() body: CheckoutRequestDto,
  ): Promise<CheckoutResponseDto> {
    const business = requireBusiness(merchant.business);
    if (!merchant.email) {
      throw new BadRequestException('Add an email to your account before subscribing.');
    }
    return this.subscriptions.beginCheckout(business.id, body.tier, body.interval, {
      email: merchant.email,
      name: business.name,
    });
  }

  @Post('cancel')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cancel the paid plan at the end of the current period' })
  async cancel(@CurrentMerchant() merchant: MerchantWithBusiness): Promise<void> {
    await this.subscriptions.cancel(requireBusiness(merchant.business).id);
  }

  @Post('redeem')
  @ApiOperation({
    summary: 'Redeem a promo code (timed free plan) or a lifetime code (AppSumo, stackable)',
  })
  @ApiOkResponse({ type: SubscriptionStateDto })
  async redeem(
    @CurrentMerchant() merchant: MerchantWithBusiness,
    @Body() body: RedeemRequestDto,
  ): Promise<SubscriptionStateDto> {
    const businessId = requireBusiness(merchant.business).id;
    const billingEnabled = this.subscriptions.billingEnabled;
    // One box in the UI takes both kinds; lifetime codes are looked up first.
    if (await this.lifetime.exists(body.code)) {
      return this.lifetime.redeem(businessId, body.code, billingEnabled);
    }
    return this.promo.redeem(businessId, body.code, billingEnabled);
  }
}

/** Promo-code management for platform operators. */
@ApiTags('Admin · Billing')
@ApiBearerAuth()
@AdminRoute()
@RequireCapability('promos.manage')
@Controller('admin/promo-codes')
export class PromoAdminController {
  constructor(
    private readonly promo: PromoService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List promo codes with redemption counts' })
  @ApiOkResponse({ type: PromoCodeDto, isArray: true })
  async list(): Promise<PromoCodeDto[]> {
    return (await this.promo.list()).map(PromoCodeDto.from);
  }

  @Post()
  @ApiOperation({ summary: 'Create a promo code' })
  @ApiOkResponse({ type: PromoCodeDto })
  async create(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Body() dto: CreatePromoCodeDto,
  ): Promise<PromoCodeDto> {
    const created = await this.promo.create({
      code: dto.code,
      tier: dto.tier,
      freeMonths: dto.freeMonths,
      maxRedemptions: dto.maxRedemptions,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });
    // Bug #N1 (admin audit gap): every promo-code mutation is a
    // billing-affecting action performed by a platform operator and MUST leave
    // an audit trail. Mirrors the shape used elsewhere in AdminController
    // (customer.looked_up, merchant.suspended, …).
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: 'promo.created',
      targetType: 'promo_code',
      targetId: created.id,
      targetLabel: created.code,
      metadata: {
        tier: created.tier,
        freeMonths: created.freeMonths,
        maxRedemptions: created.maxRedemptions,
        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return PromoCodeDto.from(created);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Enable or disable a promo code' })
  @ApiOkResponse({ type: PromoCodeDto })
  async setActive(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Param('id') id: string,
    @Body() dto: SetPromoActiveDto,
  ): Promise<PromoCodeDto> {
    const updated = await this.promo.setActive(id, dto.active);
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: dto.active ? 'promo.activated' : 'promo.deactivated',
      targetType: 'promo_code',
      targetId: updated.id,
      targetLabel: updated.code,
      metadata: { active: dto.active },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return PromoCodeDto.from(updated);
  }

  // ── Multiple codes (batches of unique one-use codes) ───────────────────────

  @Get('batches')
  @ApiOperation({ summary: 'List promo code batches with redemption counts' })
  @ApiOkResponse({ type: PromoBatchDto, isArray: true })
  async listBatches(): Promise<PromoBatchDto[]> {
    return (await this.promo.listBatches()).map(PromoBatchDto.from);
  }

  @Post('batches')
  @ApiOperation({ summary: 'Generate a batch of unique one-use promo codes' })
  @ApiOkResponse({ type: CreatePromoBatchResponseDto })
  async createBatch(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Body() dto: CreatePromoBatchDto,
  ): Promise<CreatePromoBatchResponseDto> {
    const { batch, codes } = await this.promo.createBatch({
      label: dto.label,
      prefix: dto.prefix,
      count: dto.count,
      tier: dto.tier,
      freeMonths: dto.freeMonths,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: 'promo.batch_created',
      targetType: 'promo_batch',
      targetId: batch.id,
      targetLabel: batch.label,
      metadata: {
        prefix: batch.prefix,
        count: codes.length,
        tier: batch.tier,
        freeMonths: batch.freeMonths,
        expiresAt: batch.expiresAt ? batch.expiresAt.toISOString() : null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return {
      batch: PromoBatchDto.from({ batch, redeemedCount: 0, activeCount: codes.length }),
      codes,
    };
  }

  @Get('batches/:id/codes')
  @ApiOperation({ summary: 'Every code in a batch with who redeemed it (CSV export)' })
  @ApiOkResponse({ type: PromoBatchCodesDto })
  async batchCodes(@Param('id') id: string): Promise<PromoBatchCodesDto> {
    const { batch, codes } = await this.promo.batchCodes(id);
    const redeemed = codes.filter((c) => c.redeemedAt).length;
    const active = codes.filter((c) => c.active).length;
    return {
      batch: PromoBatchDto.from({ batch, redeemedCount: redeemed, activeCount: active }),
      codes,
    };
  }

  @Patch('batches/:id')
  @ApiOperation({ summary: 'Enable or disable every code in a batch' })
  @ApiOkResponse({ type: PromoBatchDto })
  async setBatchActive(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Param('id') id: string,
    @Body() dto: SetPromoActiveDto,
  ): Promise<PromoBatchDto> {
    const summary = await this.promo.setBatchActive(id, dto.active);
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: dto.active ? 'promo.batch_activated' : 'promo.batch_deactivated',
      targetType: 'promo_batch',
      targetId: summary.batch.id,
      targetLabel: summary.batch.label,
      metadata: { active: dto.active, codeCount: summary.batch.codeCount },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return PromoBatchDto.from(summary);
  }
}

/**
 * Receives Dodo Payments webhooks. Public (no bearer auth) — trust comes from
 * the Standard Webhooks signature over the raw body, not from a session.
 */
@ApiTags('Billing · Webhooks')
@Controller('billing/webhook')
export class DodoWebhookController {
  private readonly logger = new Logger(DodoWebhookController.name);

  constructor(
    private readonly dodo: DodoService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  @Public()
  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Dodo Payments event receiver (signature-verified)' })
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('webhook-id') id: string,
    @Headers('webhook-timestamp') timestamp: string,
    @Headers('webhook-signature') signature: string,
  ): Promise<{ received: true }> {
    const raw = req.rawBody?.toString('utf8');
    if (!raw) throw new BadRequestException('Missing body');

    if (!this.dodo.verifyWebhook(raw, { id, timestamp, signature })) {
      // 400 (not 500) so Dodo doesn't hammer retries on a bad signature.
      throw new BadRequestException('Invalid webhook signature');
    }

    let event: DodoWebhookEvent;
    try {
      event = JSON.parse(raw) as DodoWebhookEvent;
    } catch {
      throw new BadRequestException('Invalid JSON');
    }

    await this.subscriptions.applyWebhookEvent(event);
    return { received: true };
  }
}

/** Lifetime-deal (AppSumo) code management for platform operators. */
@ApiTags('Admin · Billing')
@ApiBearerAuth()
@AdminRoute()
@RequireCapability('promos.manage')
@Controller('admin/lifetime-codes')
export class LifetimeCodeAdminController {
  constructor(
    private readonly lifetime: LifetimeCodeService,
    private readonly audit: AuditService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Counts of lifetime codes: total, redeemed, revoked, available' })
  @ApiOkResponse({ type: LifetimeCodeSummaryDto })
  summary(): Promise<LifetimeCodeSummaryDto> {
    return this.lifetime.summary();
  }

  @Get('batches')
  @ApiOperation({ summary: 'Generated lifetime-code batches with redemption counts' })
  @ApiOkResponse({ type: LifetimeBatchDto, isArray: true })
  batches(): Promise<LifetimeBatchDto[]> {
    return this.lifetime.listBatches();
  }

  @Get('batches/:batch/codes')
  @ApiOperation({ summary: 'Every code in a batch with its state, for the AppSumo CSV' })
  @ApiOkResponse({ type: LifetimeBatchCodeDto, isArray: true })
  batchCodes(@Param('batch') batch: string): Promise<LifetimeBatchCodeDto[]> {
    return this.lifetime.batchCodes(batch);
  }

  @Post('generate')
  @ApiOperation({ summary: 'Mint a batch of single-use lifetime codes for the AppSumo CSV' })
  @ApiOkResponse({ type: GenerateLifetimeCodesResponseDto })
  async generate(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Body() dto: GenerateLifetimeCodesDto,
  ): Promise<GenerateLifetimeCodesResponseDto> {
    const batch = dto.batch?.trim() || `appsumo-${new Date().toISOString().slice(0, 10)}`;
    const codes = await this.lifetime.generate(dto.count, batch);
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: 'lifetime_codes.generated',
      targetType: 'lifetime_code_batch',
      targetId: batch,
      targetLabel: batch,
      metadata: { requested: dto.count, created: codes.length },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { batch, codes };
  }

  @Post('revoke')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke refunded codes and recompute each holder\'s plan' })
  @ApiOkResponse({ type: RevokeLifetimeCodeResultDto, isArray: true })
  async revoke(
    @CurrentAdmin() admin: PlatformAdmin,
    @RequestContext() meta: { ipAddress: string | null; userAgent: string | null },
    @Body() dto: RevokeLifetimeCodesDto,
  ): Promise<RevokeLifetimeCodeResultDto[]> {
    const results = await this.lifetime.revoke(dto.codes);
    await this.audit.record({
      actorType: AuditActorType.ADMIN,
      adminId: admin.id,
      actorLabel: admin.email,
      action: 'lifetime_codes.revoked',
      targetType: 'lifetime_code_batch',
      targetId: null,
      targetLabel: `${results.filter((r) => r.status === 'revoked').length} codes`,
      metadata: {
        revoked: results.filter((r) => r.status === 'revoked').map((r) => r.code),
        affectedBusinesses: [...new Set(results.map((r) => r.businessId).filter(Boolean))],
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return results;
  }
}
