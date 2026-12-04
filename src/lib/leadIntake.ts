import type { NextApiRequest } from 'next';
import { prisma } from '@/lib/prisma';
import { BUSINESS_TEAM_ROLES } from '@/lib/leadTypes';

// Public contact forms post here, so it is the one unauthenticated write path in the app. A honeypot field
// and a small per-visitor limit keep it from being used to flood the team's inbox.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > MAX_PER_WINDOW;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
}

export function clientIp(req: NextApiRequest): string {
  return (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ?? req.socket.remoteAddress ?? 'unknown';
}

export type IntakeResult = { status: number; body: { ok?: true; error?: string } };

/** Validates a contact-form submission and files it as a lead (for a project, or aura's own site when projectId is null). */
export async function receiveLead(req: NextApiRequest, projectId: string | null): Promise<IntakeResult> {
  const body = req.body ?? {};
  // Bots fill every field; a person never sees this one. Pretend success so they learn nothing.
  if (typeof body.website === 'string' && body.website) return { status: 201, body: { ok: true } };

  if (rateLimited(`${projectId ?? 'aura'}:${clientIp(req)}`)) return { status: 429, body: { error: 'Too many messages. Please try again later.' } };

  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const message = clean(body.message, 5000);
  if (!name || !email || !message) return { status: 400, body: { error: 'Name, email and message are required' } };
  if (!EMAIL_RE.test(email)) return { status: 400, body: { error: 'Enter a valid email address' } };

  const topic = clean(body.topic, 80);
  const lead = await prisma.lead.create({
    data: {
      name,
      email,
      projectId,
      company: clean(body.company, 160),
      teamSize: clean(body.teamSize, 60),
      topic,
      messages: { create: { inbound: true, subject: topic ? `aura: ${topic}` : 'Website enquiry', body: message } },
    },
    include: { project: { select: { name: true } } },
  });

  // Tell the whole BD team (and admins) a new lead has arrived.
  // For a project's website that means the manager, admins and the members assigned to it; aura's own site notifies everyone.
  const team = await prisma.user.findMany({
    where: {
      isActive: true,
      role: { in: [...BUSINESS_TEAM_ROLES] },
      ...(projectId ? { OR: [{ role: { in: ['ADMIN', 'BUSINESS_MANAGER'] } }, { businessProjects: { some: { projectId } } }] } : {}),
    },
    select: { id: true },
  });
  if (team.length) {
    await prisma.notification.createMany({
      data: team.map((u) => ({
        userId: u.id,
        type: 'ASSIGNMENT' as const,
        message: `New lead from ${lead.name}${lead.company ? ` (${lead.company})` : ''}${lead.project ? ` via ${lead.project.name}` : ''}`,
        link: `/business/team/leads/${lead.id}`,
      })),
    });
  }

  return { status: 201, body: { ok: true } };
}
