import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/auth.decorators';
import { SubscribeLeadDto, UnsubscribeReasonDto } from './dto/leads.dto';
import { LeadsService } from './leads.service';

/** Throttle key defaults to the caller IP — 3 subscribes / hour / IP. */
const SUBSCRIBE_THROTTLE = { default: { limit: 3, ttl: 60 * 60 * 1_000 } };

const HTML = 'text/html; charset=utf-8';

function escape(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The success page shown after visiting an unsubscribe link. We deliberately
 * show the same page for a valid, an already-used, and a bogus token — the
 * URL is unguessable, so the only way to hit it is by clicking the link, and
 * revealing "no such token" would leak that an address is or isn't in the
 * list.
 */
function successPage(alreadyDone: boolean, submitted: boolean, token: string): string {
  const heading = submitted
    ? "Thanks — we won't email you again"
    : "You've been unsubscribed";
  const intro = alreadyDone && !submitted
    ? 'This address is already off the Stamposa updates list. No further action needed.'
    : "You're off the Stamposa product-updates list. You can close this tab.";

  const safeToken = escape(token);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Unsubscribed · Stamposa</title>
  <meta name="robots" content="noindex">
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      font: 16px/1.55 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      padding: 48px 20px;
    }
    .card {
      max-width: 520px;
      margin: 0 auto;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 32px 28px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    p { margin: 0 0 12px; color: #475569; }
    label { display: block; font-size: 13px; color: #475569; margin-top: 18px; margin-bottom: 6px; }
    textarea {
      width: 100%;
      min-height: 84px;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font: inherit;
      resize: vertical;
    }
    button {
      margin-top: 12px;
      background: #4f46e5;
      color: #fff;
      border: 0;
      padding: 10px 16px;
      border-radius: 8px;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .footer { margin-top: 20px; font-size: 13px; color: #94a3b8; }
    @media (prefers-color-scheme: dark) {
      body { background: #0b1220; color: #f1f5f9; }
      .card { background: #0f172a; border-color: #1e293b; }
      p, label { color: #cbd5e1; }
      textarea { background: #1e293b; border-color: #334155; color: #f1f5f9; }
      .footer { color: #64748b; }
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escape(heading)}</h1>
    <p>${escape(intro)}</p>
    ${
      submitted
        ? ''
        : `<form method="post" action="/v1/public/leads/unsubscribe/${safeToken}">
      <label for="reason">Mind sharing why? (optional)</label>
      <textarea id="reason" name="reason" maxlength="200" placeholder="Too many emails, not relevant, etc."></textarea>
      <button type="submit">Send feedback</button>
    </form>`
    }
    <p class="footer">Stamposa — digital loyalty cards for cafés, salons and shops.</p>
  </div>
</body>
</html>`;
}

@ApiTags('Public · Leads')
@Controller('public/leads')
export class PublicLeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Public()
  @Throttle(SUBSCRIBE_THROTTLE)
  @Post('subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Opt in for Stamposa product updates' })
  async subscribe(@Body() body: SubscribeLeadDto): Promise<{ ok: true }> {
    // Fire and forget — we never leak whether the row already existed.
    await this.leads.subscribe({
      email: body.email,
      name: body.name,
      source: body.source,
      tags: body.tags,
    });
    return { ok: true };
  }

  @Public()
  @Get('unsubscribe/:token')
  @Header('Content-Type', HTML)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One-click unsubscribe page (idempotent)' })
  async unsubscribeGet(@Param('token') token: string): Promise<string> {
    const lead = await this.leads.unsubscribeByToken(token);
    // "already done" = the token was known and already unsubscribed. Unknown
    // tokens still land on the same page to prevent enumeration.
    const alreadyDone = lead !== null && lead.unsubscribedAt !== null && lead.unsubscribeReason === null;
    return successPage(alreadyDone, false, token);
  }

  @Public()
  @Post('unsubscribe/:token')
  @Header('Content-Type', HTML)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Record a reason for the unsubscribe' })
  async unsubscribePost(
    @Param('token') token: string,
    @Body() body: UnsubscribeReasonDto,
  ): Promise<string> {
    await this.leads.unsubscribeByToken(token, body.reason);
    return successPage(true, true, token);
  }
}
