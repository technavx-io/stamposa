import { Module } from '@nestjs/common';
import {
  DodoWebhookController,
  LifetimeCodeAdminController,
  MerchantSubscriptionController,
  PromoAdminController,
  PublicPlansController,
  PublicRedeemController,
} from './billing.controller';
import { DodoService } from './dodo.service';
import { EntitlementsService } from './entitlements.service';
import { LifetimeCodeService } from './lifetime-code.service';
import { PromoService } from './promo.service';
import { SubscriptionService } from './subscription.service';

/**
 * Subscriptions, plan catalog, entitlements, promo codes and the Dodo Payments
 * integration. Exports the services other domains consume: SubscriptionService
 * (business creation seeds a trial) and EntitlementsService (feature gating).
 * Depends only on Prisma + config, so anyone can import it without a cycle.
 */
@Module({
  controllers: [
    PublicPlansController,
    PublicRedeemController,
    MerchantSubscriptionController,
    DodoWebhookController,
    PromoAdminController,
    LifetimeCodeAdminController,
  ],
  providers: [
    SubscriptionService,
    EntitlementsService,
    DodoService,
    PromoService,
    LifetimeCodeService,
  ],
  exports: [SubscriptionService, EntitlementsService],
})
export class BillingModule {}
