import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import type { Env } from '../../config/env.js';
import { logger } from '../logger.js';

// One email, ready to send. The email job's payload has exactly this shape.
export const mailMessageSchema = z.object({
  to: z.array(z.email()).min(1),
  subject: z.string().min(1),
  html: z.string().min(1),
  // The same message as plain text, for mail apps that do not show HTML.
  text: z.string().min(1),
});
export type MailMessage = z.infer<typeof mailMessageSchema>;

// Anything that can deliver an email. The worker only knows this interface,
// so development, tests and production can each plug in their own.
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

// apps/server/storage/mail (this file is at apps/server/src/lib/mail).
const MAIL_FOLDER = fileURLToPath(new URL('../../../storage/mail/', import.meta.url));

// Development: nothing leaves the computer. Each email is saved as an .html file
// you can open in a browser, and its text (with any links) is written to the log.
export function createFileMailer(folder: string = MAIL_FOLDER): Mailer {
  return {
    async send(message) {
      await mkdir(folder, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const slug = message.subject
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const file = `${folder}${stamp}-${slug}.html`;
      const header = `<!--\n  To: ${message.to.join(', ')}\n  Subject: ${message.subject}\n-->\n`;
      await writeFile(file, header + message.html, 'utf8');
      logger.info(
        { to: message.to, subject: message.subject, file, text: message.text },
        'Email saved to the dev mail folder (MAIL_TRANSPORT=file, so it was not sent)',
      );
    },
  };
}

// Production (and development, once SMTP details are in .env): really sends, through
// any SMTP account. The defaults are Gmail's: smtp.gmail.com, port 465, and an app password.
export function createSmtpMailer(env: Env): Mailer {
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // Port 465 is encrypted from the first byte. Other ports (587) start plain and upgrade.
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  const from = { name: env.MAIL_FROM_NAME, address: env.MAIL_FROM_ADDRESS ?? env.SMTP_USER ?? '' };

  return {
    async send(message) {
      await transport.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      logger.info({ to: message.to, subject: message.subject }, 'Email sent');
    },
  };
}

export function createMailer(env: Env): Mailer {
  return env.MAIL_TRANSPORT === 'smtp' ? createSmtpMailer(env) : createFileMailer();
}
