import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { AdminLeadsController } from './admin-leads.controller';
import { LeadsService } from './leads.service';
import { PublicLeadsController } from './public-leads.controller';

/**
 * Marketing-notification list. Two doors: unauthenticated stamposa.com
 * subscribers on /public/leads (rate-limited, no data leaked in responses),
 * and platform admins on /admin/leads for list, export and broadcasts. The
 * global admin and tenant guards each ignore the other's routes.
 */
@Module({
  imports: [EmailModule],
  controllers: [PublicLeadsController, AdminLeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class LeadsModule {}
