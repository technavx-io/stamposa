import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { EmailProvider } from './email.types';

/**
 * Transactional email via Resend (https://resend.com).
 *
 * We use the plain HTTPS API rather than the `resend` SDK because Node 22
 * already ships fetch and we only need one endpoint — dropping the SDK
 * saves an install and one more thing to keep patched. The failure surface
 * is the same as SMTP: throw on any non-2xx, log the reason, let the
 * caller decide how loudly the user hears about it.
 */
@Injectable()
export class ResendEmailProvider implements EmailProvider {
  private readonly logger = new Logger('Email');
  private readonly endpoint = 'https://api.resend.com/emails';

  constructor(private readonly config: AppConfigService) {}

  async sendEmail(params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    const resend = this.config.resend;
    if (!resend) {
      throw new Error(
        'EMAIL_PROVIDER=resend but RESEND_API_KEY is not configured.',
      );
    }

    let res: Response;
    try {
      res = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Resend send to ${params.to} failed (network): ${message}`);
      throw err;
    }

    if (!res.ok) {
      // Resend returns a JSON error body; read it as text so we surface
      // both structured responses and the rare HTML error page equally.
      const detail = await res.text().catch(() => '<no body>');
      const message = `Resend send to ${params.to} failed: ${res.status} ${res.statusText} — ${detail}`;
      this.logger.error(message);
      throw new Error(message);
    }
  }
}
