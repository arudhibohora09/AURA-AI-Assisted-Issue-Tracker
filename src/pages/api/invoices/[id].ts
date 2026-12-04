import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageBilling, canManagePlans } from '@/lib/billing';
import { canAccessClient } from '@/lib/businessAccess';
import { sendInvoice } from '@/lib/invoiceMail';

/** PATCH { action: 'send' | 'paid' | 'void' } — moves an invoice along its life: Draft → Sent → Paid, or Void. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid invoice id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageBilling(user.role)) return res.status(403).json({ error: 'Only the business development team can manage invoices' });

  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { client: { select: { ownerId: true } } } });
  if (!invoice || !canAccessClient(user, invoice.client)) return res.status(404).json({ error: 'Invoice not found' });
  if (invoice.status === 'VOID') return res.status(400).json({ error: 'A void invoice cannot be changed' });

  const { action } = req.body ?? {};

  if (action === 'send') {
    if (invoice.status === 'PAID') return res.status(400).json({ error: 'This invoice is already paid' });
    const { emailed } = await sendInvoice(invoice.id);
    return res.status(200).json({ status: 'SENT', emailed });
  }
  if (action === 'paid') {
    if (invoice.status === 'PAID') return res.status(400).json({ error: 'This invoice is already paid' });
    await prisma.invoice.update({ where: { id }, data: { status: 'PAID', paidAt: new Date() } });
    return res.status(200).json({ status: 'PAID' });
  }
  if (action === 'void') {
    if (!canManagePlans(user.role)) return res.status(403).json({ error: 'Only the business manager can void an invoice' });
    if (invoice.status === 'PAID') return res.status(400).json({ error: 'A paid invoice cannot be voided' });
    await prisma.invoice.update({ where: { id }, data: { status: 'VOID' } });
    return res.status(200).json({ status: 'VOID' });
  }
  return res.status(400).json({ error: 'action must be "send", "paid" or "void"' });
}
