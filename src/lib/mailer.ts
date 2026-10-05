import nodemailer, { type Transporter } from 'nodemailer';

// Reminder emails go out through SMTP when SMTP_HOST is set (SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM).
// Without it the email toggle still saves, but nothing is sent.
export const isMailConfigured = Boolean(process.env.SMTP_HOST);

let transport: Transporter | null = null;

export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!isMailConfigured) return false;
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_PORT === '465',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM ?? process.env.SMTP_USER ?? 'aura@localhost', to, subject, text });
    return true;
  } catch (err) {
    console.error('Failed to send email', err);
    return false;
  }
}
