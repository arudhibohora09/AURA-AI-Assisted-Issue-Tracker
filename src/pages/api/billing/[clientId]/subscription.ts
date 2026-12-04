import type { NextApiRequest, NextApiResponse } from 'next';
import type { SubscriptionEventType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageBilling, canManagePlans } from '@/lib/billing';
import { canAccessClient } from '@/lib/businessAccess';
import { monthlyEquivalent } from '@/lib/billingTypes';

/**
 * POST { action: 'set', planId, note? }  start, upgrade, downgrade or reactivate a client's package
 * POST { action: 'cancel', note? }       cancel it
 * Every change is logged as a SubscriptionEvent so the history shows who changed what.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { clientId } = req.query;
  if (typeof clientId !== 'string') return res.status(400).json({ error: 'Invalid client id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageBilling(user.role)) return res.status(403).json({ error: 'Only the business development team can change subscriptions' });

  const client = await prisma.clientProfile.findUnique({ where: { id: clientId }, include: { subscription: { include: { plan: true } } } });
  if (!client || !canAccessClient(user, client)) return res.status(404).json({ error: 'Client not found' });
  const current = client.subscription;

  const { action, planId, note } = req.body ?? {};
  const cleanNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 500) : null;

  if (action === 'cancel') {
    if (!canManagePlans(user.role)) return res.status(403).json({ error: 'Only the business manager can cancel a subscription' });
    if (!current || current.status !== 'ACTIVE') return res.status(400).json({ error: 'There is no active subscription to cancel' });
    await prisma.$transaction([
      prisma.subscription.update({ where: { id: current.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } }),
      prisma.subscriptionEvent.create({ data: { subscriptionId: current.id, type: 'CANCELLED', fromPlanName: current.plan.name, note: cleanNote, byId: user.id } }),
    ]);
    return res.status(200).json({ ok: true });
  }

  if (action === 'set') {
    if (typeof planId !== 'string') return res.status(400).json({ error: 'Choose a plan' });
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) return res.status(400).json({ error: 'That plan is not available' });

    if (!current) {
      const created = await prisma.subscription.create({ data: { clientProfileId: client.id, planId: plan.id } });
      await prisma.subscriptionEvent.create({ data: { subscriptionId: created.id, type: 'STARTED', toPlanName: plan.name, note: cleanNote, byId: user.id } });
      return res.status(200).json({ ok: true });
    }

    const reactivating = current.status === 'CANCELLED';
    if (!reactivating && current.planId === plan.id) return res.status(400).json({ error: 'The client is already on this plan' });

    let type: SubscriptionEventType = 'REACTIVATED';
    if (!reactivating) {
      const before = monthlyEquivalent(current.plan);
      const after = monthlyEquivalent(plan);
      type = after > before ? 'UPGRADED' : after < before ? 'DOWNGRADED' : 'CHANGED';
    }
    await prisma.$transaction([
      prisma.subscription.update({ where: { id: current.id }, data: { planId: plan.id, status: 'ACTIVE', cancelledAt: null, ...(reactivating ? { startedAt: new Date() } : {}) } }),
      prisma.subscriptionEvent.create({ data: { subscriptionId: current.id, type, fromPlanName: current.plan.name, toPlanName: plan.name, note: cleanNote, byId: user.id } }),
    ]);
    return res.status(200).json({ ok: true, type });
  }

  return res.status(400).json({ error: 'action must be "set" or "cancel"' });
}
