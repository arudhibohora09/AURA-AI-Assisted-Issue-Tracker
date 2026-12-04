import bcrypt from 'bcryptjs';
import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { generateTemporaryPassword } from '@/lib/passwords';
import { slugify, uniqueProjectSlug } from '@/lib/slug';
import { sendMail } from '@/lib/mailer';
import { canAccessProject } from '@/lib/businessAccess';

export type PortalInput = {
  /** The signed-in team member creating it. */
  actorId: string;
  /** Used to check they may use the chosen project. */
  actor?: Pick<User, 'id' | 'role'>;
  /** The business development member who will own and look after this client. */
  ownerId: string;
  name: string;
  /** The username the client signs in with. */
  loginEmail: string;
  /** Where to email them, when it differs from the login username. */
  contactEmail?: string | null;
  companyName: string;
  phone?: string | null;
  projectId?: string | null;
  newProjectName?: string | null;
  emailLogin?: boolean;
};

export type PortalResult =
  | { ok: true; clientProfileId: string; username: string; temporaryPassword: string; projectName: string; emailed: boolean }
  | { ok: false; status: number; error: string };

/** Creates a client login plus their portal on an existing or brand-new project. Shared by "convert lead" and "new client". */
export async function createClientPortal(input: PortalInput): Promise<PortalResult> {
  const name = input.name.trim();
  const loginEmail = input.loginEmail.trim();
  const companyName = input.companyName.trim();
  if (!name || !loginEmail || !companyName) return { ok: false, status: 400, error: 'Name, email and company name are required' };
  if (await prisma.user.findUnique({ where: { email: loginEmail } })) return { ok: false, status: 409, error: 'A user with that email already exists' };

  let project;
  if (input.projectId) {
    project = await prisma.project.findUnique({ where: { id: input.projectId } });
    if (!project) return { ok: false, status: 404, error: 'Project not found' };
    if (input.actor && !(await canAccessProject(input.actor, project.id))) return { ok: false, status: 403, error: 'You are not assigned to that project' };
  } else if (input.newProjectName?.trim()) {
    project = await prisma.project.create({
      data: { name: input.newProjectName.trim(), clientName: companyName, slug: await uniqueProjectSlug(slugify(input.newProjectName)), businessMembers: { create: { userId: input.ownerId } } },
    });
  } else {
    return { ok: false, status: 400, error: 'Choose a project or name a new one' };
  }

  const temporaryPassword = generateTemporaryPassword();
  const contactEmail = input.contactEmail?.trim() || null;
  const created = await prisma.user.create({
    data: {
      name,
      email: loginEmail,
      contactEmail,
      passwordHash: await bcrypt.hash(temporaryPassword, 10),
      role: 'CLIENT',
      isActive: true,
      clientProfile: { create: { companyName, phone: input.phone?.trim() || null, projectId: project.id, ownerId: input.ownerId } },
    },
    include: { clientProfile: true },
  });

  let emailed = false;
  const to = contactEmail ?? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail) ? loginEmail : null);
  if (input.emailLogin && to) {
    const base = process.env.APP_URL ?? 'http://localhost:3000';
    emailed = await sendMail(
      to,
      'Your aura client portal',
      `Hi ${name},\n\nYour client portal is ready.\n\nSign in: ${base}/business/login\nUsername: ${loginEmail}\nTemporary password: ${temporaryPassword}\n\nPlease change your password after signing in.`
    );
  }

  return { ok: true, clientProfileId: created.clientProfile!.id, username: created.email, temporaryPassword, projectName: project.name, emailed };
}
