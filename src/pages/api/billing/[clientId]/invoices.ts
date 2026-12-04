import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageBilling } from '@/lib/billing';
import { canAccessClient } from '@/lib/businessAccess';
import { CURRENCIES } from '@/lib/billingTypes';
import { sendInvoice } from '@/lib/invoiceMail';

/** POST { currency, dueDate, notes?, items: [{ description, quantity, unitAmount }], send? } — unitAmount is in minor units. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { clientId } = req.query;
  if (typeof clientId !== 'string') return res.status(400).json({ error: 'Invalid client id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageBilling(user.role)) return res.status(403).json({ error: 'Only the business development team can create invoices' });

  const client = await prisma.clientProfile.findUnique({ where: { id: clientId } });
  if (!client || !canAccessClient(user, client)) return res.status(404).json({ error: 'Client not found' });

  const { currency, dueDate, notes, items, send } = req.body ?? {};
  if (typeof currency !== 'string' || !(CURRENCIES as readonly string[]).includes(currency)) return res.status(400).json({ error: 'Unsupported currency' });
  const due = typeof dueDate === 'string' ? new Date(dueDate) : null;
  if (!due || Number.isNaN(due.getTime())) return res.status(400).json({ error: 'A due date is required' });
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) return res.status(400).json({ error: 'Add at least one line item' });

  const rows: { description: string; quantity: number; unitAmount: number }[] = [];
  for (const it of items) {
    const description = typeof it?.description === 'string' ? it.description.trim().slice(0, 200) : '';
    if (!description) return res.status(400).json({ error: 'Every line item needs a description' });
    if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 100000) return res.status(400).json({ error: 'Quantity must be a whole number of at least 1' });
    if (!Number.isInteger(it.unitAmount) || it.unitAmount < 0) return res.status(400).json({ error: 'Enter a valid price for every line item' });
    rows.push({ description, quantity: it.quantity, unitAmount: it.unitAmount });
  }

  const invoice = await prisma.invoice.create({
    data: {
      clientProfileId: client.id,
      currency,
      dueDate: due,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 2000) : null,
      createdById: user.id,
      items: { create: rows },
    },
  });

  const emailed = send ? (await sendInvoice(invoice.id)).emailed : false;
  return res.status(201).json({ id: invoice.id, number: invoice.number, sent: Boolean(send), emailed });
}
