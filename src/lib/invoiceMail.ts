import { prisma } from '@/lib/prisma';
import { sendMail } from '@/lib/mailer';
import { clientEmail } from '@/lib/billing';
import { formatMoney, invoiceTotal } from '@/lib/billingTypes';

/**
 * Marks an invoice as sent and emails it to the client. The invoice is visible in the client's portal
 * either way, so a missing SMTP setup (or client address) doesn't block sending — `emailed` reports it.
 */
export async function sendInvoice(invoiceId: string): Promise<{ emailed: boolean }> {
  const invoice = await prisma.invoice.update({
    where: { id: invoiceId },
    data: { status: 'SENT', sentAt: new Date() },
    include: { items: true, client: { include: { user: true } } },
  });

  const to = clientEmail(invoice.client.user);
  if (!to) return { emailed: false };

  const base = process.env.APP_URL ?? 'http://localhost:3000';
  const lines = invoice.items.map((i) => `  ${i.description}  ×${i.quantity}  ${formatMoney(i.quantity * i.unitAmount, invoice.currency)}`);
  const text = [
    `Hi ${invoice.client.user.name},`,
    '',
    `Here is invoice #${invoice.number} for ${invoice.client.companyName}.`,
    '',
    ...lines,
    '',
    `Total: ${formatMoney(invoiceTotal(invoice.items), invoice.currency)}`,
    `Due: ${invoice.dueDate.toISOString().slice(0, 10)}`,
    ...(invoice.notes ? ['', invoice.notes] : []),
    '',
    `You can view it any time in your client portal: ${base}/business/billing`,
  ].join('\n');

  return { emailed: await sendMail(to, `Invoice #${invoice.number} from aura`, text) };
}
