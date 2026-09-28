import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlatformAdmin } from '@prisma/client';
import type { Response } from 'express';
import { AdminRoute, CurrentAdmin } from '../admin/decorators/admin.decorators';
import { forbidden, notFound } from '../common/exceptions';
import { AdminLeadQueryDto, BroadcastDto, BroadcastTestDto } from './dto/leads.dto';
import { LeadsService } from './leads.service';

/** 1 broadcast / minute / admin. Test previews are on a lighter cap. */
const BROADCAST_THROTTLE = { default: { limit: 1, ttl: 60_000 } };
const BROADCAST_TEST_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

/**
 * Marketing broadcasts touch every subscriber's inbox, so they're gated to
 * the two founder-adjacent roles rather than any admin. This mirrors what a
 * dedicated capability would do — kept inline here because the capability
 * map isn't in this module's blast radius.
 */
function assertLeadsWriter(admin: PlatformAdmin): void {
  if (admin.role !== 'SUPER_ADMIN' && admin.role !== 'OPS') {
    throw forbidden(
      'INSUFFICIENT_ROLE',
      `Your role (${admin.role.replace('_', ' ').toLowerCase()}) cannot manage the marketing list.`,
    );
  }
}

function csvEscape(v: string | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

@ApiTags('Admin · Leads')
@ApiBearerAuth()
@AdminRoute()
@Controller('admin/leads')
export class AdminLeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @ApiOperation({ summary: 'Paginated marketing leads with filters' })
  async list(@Query() query: AdminLeadQueryDto) {
    return this.leads.list({
      page: query.page,
      limit: query.limit,
      subscribed: query.subscribed,
      tag: query.tag,
      q: query.q,
    });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Subscriber count and last-90-days trend' })
  async summary() {
    return this.leads.summary();
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="stamposa-leads.csv"')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'CSV export of the filtered lead set' })
  async exportCsv(
    @Query() query: AdminLeadQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const rows = await this.leads.listAll({
      subscribed: query.subscribed,
      tag: query.tag,
      q: query.q,
    });

    const header = 'email,name,source,tags,subscribed_at,unsubscribed_at\n';
    res.write(header);
    for (const r of rows) {
      res.write(
        [
          csvEscape(r.email),
          csvEscape(r.name),
          csvEscape(r.source),
          csvEscape(r.tags.join('|')),
          csvEscape(r.subscribedAt.toISOString()),
          csvEscape(r.unsubscribedAt ? r.unsubscribedAt.toISOString() : ''),
        ].join(',') + '\n',
      );
    }
    res.end();
  }

  @Delete(':id/subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin cleanup — force-unsubscribe a lead' })
  async adminUnsubscribe(
    @Param('id') id: string,
    @CurrentAdmin() admin: PlatformAdmin,
  ) {
    assertLeadsWriter(admin);
    try {
      const updated = await this.leads.adminUnsubscribe(id);
      return { id: updated.id, unsubscribedAt: updated.unsubscribedAt };
    } catch {
      throw notFound('LEAD_NOT_FOUND', 'That lead no longer exists.');
    }
  }

  @Post('broadcast/test')
  @Throttle(BROADCAST_TEST_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a preview broadcast to the current admin' })
  async testBroadcast(
    @Body() dto: BroadcastTestDto,
    @CurrentAdmin() admin: PlatformAdmin,
  ) {
    assertLeadsWriter(admin);
    await this.leads.sendPreviewTo({
      to: admin.email,
      subject: dto.subject,
      textBody: dto.textBody,
      htmlBody: dto.htmlBody,
    });
    return { sentTo: admin.email };
  }

  @Post('broadcast')
  @Throttle(BROADCAST_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a broadcast to every subscribed lead' })
  async broadcast(
    @Body() dto: BroadcastDto,
    @CurrentAdmin() admin: PlatformAdmin,
  ) {
    assertLeadsWriter(admin);
    return this.leads.broadcast({
      subject: dto.subject,
      textBody: dto.textBody,
      htmlBody: dto.htmlBody,
      tagFilter: dto.tagFilter,
    });
  }
}
