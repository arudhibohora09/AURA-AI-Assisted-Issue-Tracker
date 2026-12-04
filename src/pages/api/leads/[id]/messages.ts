import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { canAccessLead } from '@/lib/businessAccess';
import { isMailConfigured, sendMail } from '@/lib/mailer';

/** POST { subject, body } — a reply to the lead. It is emailed when SMTP is configured, and always logged on the lead. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid lead id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only the business development team can contact leads' });

  const lead = await prisma.lead.findUnique({ where: { id } });
  if (!lead || !(await canAccessLead(user, lead))) return res.status(404).json({ error: 'Lead not found' });

  const { subject, body } = req.body ?? {};
  if (typeof body !== 'string' || !body.trim()) return res.status(400).json({ error: 'Write a message first' });
  const cleanSubject = typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 200) : 'Re: your enquiry';
  const cleanBody = body.trim().slice(0, 10000);

  const emailed = await sendMail(lead.email, cleanSubject, cleanBody);

  const message = await prisma.leadMessage.create({
    data: { leadId: lead.id, inbound: false, subject: cleanSubject, body: cleanBody, senderId: user.id, emailed },
  });
  // First reply moves a fresh lead along, and the replier becomes its owner if nobody has claimed it.
  await prisma.lead.update({
    where: { id: lead.id },
    data: { ...(lead.status === 'NEW' ? { status: 'CONTACTED' } : {}), ...(lead.ownerId ? {} : { ownerId: user.id }) },
  });

  return res.status(201).json({
    message: { id: message.id, inbound: false, subject: message.subject, body: message.body, senderName: user.name, emailed, createdAt: message.createdAt.toISOString() },
    mailConfigured: isMailConfigured,
  });
}
