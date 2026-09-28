import { Logger, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { ConsoleEmailProvider } from './console-email.provider';
import { ResendEmailProvider } from './resend-email.provider';
import { SmtpEmailProvider } from './smtp-email.provider';
import { EMAIL_PROVIDER, EmailProvider } from './email.types';

@Module({
  providers: [
    ConsoleEmailProvider,
    SmtpEmailProvider,
    ResendEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      useFactory: (
        config: AppConfigService,
        consoleProvider: ConsoleEmailProvider,
        smtp: SmtpEmailProvider,
        resend: ResendEmailProvider,
      ): EmailProvider => {
        switch (config.emailProvider) {
          case 'resend':
            return resend;
          case 'smtp':
            return smtp;
          case 'console':
          default:
            if (config.isProduction) {
              new Logger('Email').warn(
                'EMAIL_PROVIDER=console in production — verification emails are only logged, so merchants cannot confirm their email. Configure Resend or SMTP.',
              );
            }
            return consoleProvider;
        }
      },
      inject: [AppConfigService, ConsoleEmailProvider, SmtpEmailProvider, ResendEmailProvider],
    },
  ],
  exports: [EMAIL_PROVIDER],
})
export class EmailModule {}
