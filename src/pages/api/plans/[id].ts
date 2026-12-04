import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManagePlans } from '@/lib/billing';
import { CURRENCIES } from '@/lib/billingTypes';

/** PATCH { name?, description?, amount?, currency?, interval?, isActive? }. Plans are retired (isActive: false), never deleted, so history stays intact. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid plan id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManagePlans(user.role)) return res.status(403).json({ error: 'Only the business manager can manage plans' });

  if (!(await prisma.plan.findUnique({ where: { id } }))) return res.status(404).json({ error: 'Plan not found' });

  const { name, description, amount, currency, interval, isActive } = req.body ?? {};
  const data: Record<string, unknown> = {};
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Plan name is required' });
    data.name = name.trim().slice(0, 80);
  }
  if (description !== undefined) data.description = typeof description === 'string' && description.trim() ? description.trim().slice(0, 500) : null;
  if (amount !== undefined) {
    if (!Number.isInteger(amount) || amount < 0) return res.status(400).json({ error: 'Enter a valid price' });
    data.amount = amount;
  }
  if (currency !== undefined) {
    if (typeof currency !== 'string' || !(CURRENCIES as readonly string[]).includes(currency)) return res.status(400).json({ error: 'Unsupported currency' });
    data.currency = currency;
  }
  if (interval !== undefined) {
    if (interval !== 'MONTHLY' && interval !== 'YEARLY') return res.status(400).json({ error: 'Billing interval must be monthly or yearly' });
    data.interval = interval;
  }
  if (isActive !== undefined) {
    if (typeof isActive !== 'boolean') return res.status(400).json({ error: 'Invalid value' });
    data.isActive = isActive;
  }

  const plan = await prisma.plan.update({ where: { id }, data });
  return res.status(200).json({ plan });
}
