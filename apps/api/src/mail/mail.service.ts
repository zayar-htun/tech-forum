import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { awsCredentials } from '../common/aws-credentials';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** e.g. the invoice PDF */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/**
 * Sends email through Amazon SES.
 *
 * Development: if SES isn't configured (no SES_FROM_EMAIL) or EMAIL_PROVIDER=console,
 * emails are printed in the API terminal instead of being sent.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly from = process.env.SES_FROM_EMAIL;
  private readonly useConsole = process.env.EMAIL_PROVIDER === 'console' || !this.from;
  private readonly ses = this.useConsole
    ? null
    : new SESv2Client({
        region: process.env.SES_REGION ?? process.env.AWS_REGION ?? 'me-central-1',
        credentials: awsCredentials('SES'), // the email IAM user
      });

  constructor() {
    if (this.useConsole) {
      this.logger.warn('Amazon SES not configured — emails will be printed here instead of sent.');
    }
  }

  async send(msg: MailMessage) {
    if (!this.ses) {
      const files = (msg.attachments ?? []).map((a) => `\n[attachment: ${a.filename}, ${Math.round(a.content.length / 1024)} KB]`).join('');
      this.logger.log(`\n----- EMAIL to ${msg.to} -----\nSubject: ${msg.subject}\n\n${msg.text}${files}\n-----------------------------`);
      return;
    }
    try {
      await this.ses.send(
        new SendEmailCommand({
          FromEmailAddress: this.from,
          Destination: { ToAddresses: [msg.to] },
          Content: {
            Simple: {
              Subject: { Data: msg.subject, Charset: 'UTF-8' },
              Body: {
                Text: { Data: msg.text, Charset: 'UTF-8' },
                Html: { Data: msg.html, Charset: 'UTF-8' },
              },
              ...(msg.attachments?.length
                ? {
                    Attachments: msg.attachments.map((a) => ({
                      FileName: a.filename,
                      RawContent: new Uint8Array(a.content),
                      ContentType: a.contentType,
                      ContentDisposition: 'ATTACHMENT' as const,
                    })),
                  }
                : {}),
            },
          },
        }),
      );
    } catch (err) {
      this.logger.error(`SES failed to send to ${msg.to}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Could not send the email. Please try again in a moment.');
    }
  }
}
