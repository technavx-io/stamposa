import { Inject, Injectable, Logger } from '@nestjs/common';
import { Lead, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PaginatedDto } from '../common/dto/pagination.dto';
import { AppConfigService } from '../config/app-config.service';
import { broadcastEmail } from '../email/email-templates';
import { EMAIL_PROVIDER, EmailProvider } from '../email/email.types';
import { PrismaService } from '../prisma/prisma.service';

export interface LeadDto {
  id: string;
  email: string;
  name: string | null;
  source: string;
  tags: string[];
  subscribedAt: Date;
  unsubscribedAt: Date | null;
  createdAt: Date;
}

export interface LeadListQuery {
  page: number;
  limit: number;
  subscribed?: boolean;
  tag?: string;
  q?: string;
}

export interface SubscribeInput {
  email: string;
  name?: string;
  source?: string;
  tags?: string[];
}

export interface BroadcastResult {
  total: number;
  sent: number;
  failed: number;
}

function newToken(): string {
  return randomBytes(32).toString('hex');
}

function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function autoHtmlFromText(text: string): string {
  // Break on blank lines → paragraphs, single newlines become <br>. Escape
  // HTML so pasted URLs and angle brackets in the plain text can't inject
  // markup into the rendered email.
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${escape(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  /**
   * Idempotent subscribe. A brand-new address gets a row with a fresh token;
   * a resubscribe flips `unsubscribedAt` back to null and rotates the token
   * so any old unsubscribe link becomes useless. The response never tells
   * the caller which branch ran — that's a privacy call at the controller
   * boundary.
   */
  async subscribe(input: SubscribeInput): Promise<Lead> {
    const email = normaliseEmail(input.email);
    const name = input.name?.trim() || null;
    const source = input.source?.trim() || 'website';
    const tags = (input.tags ?? []).map((t) => t.trim()).filter(Boolean);

    const existing = await this.prisma.lead.findUnique({ where: { email } });
    if (!existing) {
      return this.prisma.lead.create({
        data: {
          email,
          name,
          source,
          tags,
          unsubscribeToken: newToken(),
        },
      });
    }

    // Merge tags so re-scanning with a new ?ref= tag adds it without losing
    // history.
    const mergedTags = Array.from(new Set([...existing.tags, ...tags]));

    return this.prisma.lead.update({
      where: { id: existing.id },
      data: {
        // Fill in a name if we didn't have one but the visitor typed one now.
        name: existing.name ?? name,
        tags: mergedTags,
        // Resubscribe: clear the unsubscribed state and rotate the token.
        ...(existing.unsubscribedAt
          ? {
              unsubscribedAt: null,
              unsubscribeReason: null,
              subscribedAt: new Date(),
              unsubscribeToken: newToken(),
            }
          : {}),
      },
    });
  }

  /**
   * Idempotent unsubscribe. Unknown tokens return null so the controller can
   * still show the same success page (prevents enumeration).
   */
  async unsubscribeByToken(token: string, reason?: string): Promise<Lead | null> {
    const lead = await this.prisma.lead.findUnique({ where: { unsubscribeToken: token } });
    if (!lead) return null;
    if (lead.unsubscribedAt) return lead; // already off; keep original timestamp.
    return this.prisma.lead.update({
      where: { id: lead.id },
      data: {
        unsubscribedAt: new Date(),
        unsubscribeReason: reason?.trim().slice(0, 200) || null,
      },
    });
  }

  /** Admin cleanup — unsubscribe without a token, keyed by id. */
  async adminUnsubscribe(id: string): Promise<Lead> {
    return this.prisma.lead.update({
      where: { id },
      data: { unsubscribedAt: new Date() },
    });
  }

  async list(query: LeadListQuery): Promise<PaginatedDto<LeadDto>> {
    const where: Prisma.LeadWhereInput = {};
    if (query.subscribed === true) where.unsubscribedAt = null;
    if (query.subscribed === false) where.unsubscribedAt = { not: null };
    if (query.tag) where.tags = { has: query.tag };

    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy: { subscribedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);

    return PaginatedDto.of(rows.map(present), total, query.page, query.limit);
  }

  /** Every lead matching a filter — for CSV export. Streams in memory (<50k). */
  async listAll(query: Omit<LeadListQuery, 'page' | 'limit'>): Promise<Lead[]> {
    const where: Prisma.LeadWhereInput = {};
    if (query.subscribed === true) where.unsubscribedAt = null;
    if (query.subscribed === false) where.unsubscribedAt = { not: null };
    if (query.tag) where.tags = { has: query.tag };
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ];
    }
    return this.prisma.lead.findMany({ where, orderBy: { subscribedAt: 'desc' } });
  }

  /** Currently-subscribed count + count per subscription day for 90 days. */
  async summary(): Promise<{ subscribers: number; last90: { date: string; count: number }[] }> {
    const [subscribers, recent] = await Promise.all([
      this.prisma.lead.count({ where: { unsubscribedAt: null } }),
      this.prisma.lead.findMany({
        where: { subscribedAt: { gte: this.daysAgo(90) } },
        select: { subscribedAt: true },
      }),
    ]);

    const byDay = new Map<string, number>();
    for (const r of recent) {
      const key = r.subscribedAt.toISOString().slice(0, 10);
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
    // Fill zero-buckets so the trend chart isn't gappy.
    const points: { date: string; count: number }[] = [];
    for (let i = 89; i >= 0; i--) {
      const d = this.daysAgo(i).toISOString().slice(0, 10);
      points.push({ date: d, count: byDay.get(d) ?? 0 });
    }
    return { subscribers, last90: points };
  }

  /**
   * Send an email to one arbitrary recipient — used by the "send test to me"
   * preview button. Includes an unsubscribe link so the preview matches the
   * real thing, but the token here is throwaway (not persisted).
   */
  async sendPreviewTo(params: {
    to: string;
    subject: string;
    textBody: string;
    htmlBody?: string;
  }): Promise<void> {
    const throwaway = newToken();
    const unsubscribeUrl = this.buildUnsubscribeUrl(throwaway);
    const built = broadcastEmail({
      subject: params.subject,
      textBody: params.textBody,
      htmlBody: params.htmlBody,
      unsubscribeUrl,
    });
    await this.email.sendEmail({
      to: params.to,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });
  }

  /**
   * Broadcast to every currently-subscribed lead (optionally filtered by a
   * single tag). One send per recipient so each carries its own unsubscribe
   * link. Failures are logged and counted — we don't want one bad address to
   * abort the fan-out.
   */
  async broadcast(params: {
    subject: string;
    textBody: string;
    htmlBody?: string;
    tagFilter?: string;
  }): Promise<BroadcastResult> {
    const where: Prisma.LeadWhereInput = { unsubscribedAt: null };
    if (params.tagFilter) where.tags = { has: params.tagFilter };

    const recipients = await this.prisma.lead.findMany({
      where,
      select: { id: true, email: true, unsubscribeToken: true },
    });

    let sent = 0;
    let failed = 0;
    for (const lead of recipients) {
      const url = this.buildUnsubscribeUrl(lead.unsubscribeToken);
      const built = broadcastEmail({
        subject: params.subject,
        textBody: params.textBody,
        htmlBody: params.htmlBody,
        unsubscribeUrl: url,
      });
      try {
        await this.email.sendEmail({
          to: lead.email,
          subject: built.subject,
          text: built.text,
          html: built.html,
        });
        sent += 1;
      } catch (err) {
        failed += 1;
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Broadcast to ${lead.email} failed: ${message}`);
      }
    }

    this.logger.log(
      `Broadcast "${params.subject}" — recipients=${recipients.length} sent=${sent} failed=${failed}`,
    );
    return { total: recipients.length, sent, failed };
  }

  buildUnsubscribeUrl(token: string): string {
    return `${this.config.apiPublicUrl}/v1/public/leads/unsubscribe/${encodeURIComponent(token)}`;
  }

  autoHtmlFromText = autoHtmlFromText;

  private daysAgo(n: number): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - n);
    return d;
  }
}

function present(l: Lead): LeadDto {
  return {
    id: l.id,
    email: l.email,
    name: l.name,
    source: l.source,
    tags: l.tags,
    subscribedAt: l.subscribedAt,
    unsubscribedAt: l.unsubscribedAt,
    createdAt: l.createdAt,
  };
}
