import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManagePlans } from '@/lib/billing';
import { CURRENCIES } from '@/lib/billingTypes';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManagePlans(user.role)) return res.status(403).json({ error: 'Only the business manager can manage plans' });

  const { name, description, amount, currency, interval } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Plan name is required' });
  if (!Number.isInteger(amount) || amount < 0) return res.status(400).json({ error: 'Enter a valid price' });
  if (typeof currency !== 'string' || !(CURRENCIES as readonly string[]).includes(currency)) return res.status(400).json({ error: 'Unsupported currency' });
  if (interval !== 'MONTHLY' && interval !== 'YEARLY') return res.status(400).json({ error: 'Billing interval must be monthly or yearly' });

  const plan = await prisma.plan.create({
    data: { name: name.trim().slice(0, 80), description: typeof description === 'string' && description.trim() ? description.trim().slice(0, 500) : null, amount, currency, interval },
  });
  return res.status(201).json({ plan });
}
