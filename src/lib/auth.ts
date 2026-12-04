import { createHmac, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import type { GetServerSidePropsContext } from 'next';
import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import type { User } from '@prisma/client';

const COOKIE_NAME = 'session';

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error('SESSION_SECRET is not set. Add it to your .env file.');
  }
  return secret;
}

function sign(userId: string): string {
  const signature = createHmac('sha256', getSecret()).update(userId).digest('hex');
  return `${userId}.${signature}`;
}

function verify(cookieValue: string): string | null {
  const separatorIndex = cookieValue.lastIndexOf('.');
  if (separatorIndex === -1) return null;

  const userId = cookieValue.slice(0, separatorIndex);
  const signature = cookieValue.slice(separatorIndex + 1);
  const expected = createHmac('sha256', getSecret()).update(userId).digest('hex');

  const signatureBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (signatureBuf.length !== expectedBuf.length || !timingSafeEqual(signatureBuf, expectedBuf)) {
    return null;
  }
  return userId;
}

export function setSessionCookie(res: NextApiResponse, userId: string) {
  const value = sign(userId);
  const maxAge = 60 * 60 * 24 * 30;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
  );
}

export function clearSessionCookie(res: NextApiResponse) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

async function loadUser(userId: string | null): Promise<User | null> {
  if (!userId) return null;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) return null;
  return user;
}

export async function getCurrentUser(req: NextApiRequest): Promise<User | null> {
  const cookieValue = req.cookies[COOKIE_NAME];
  if (!cookieValue) return null;
  return loadUser(verify(cookieValue));
}

/**
 * The admin/admin shortcut — works on both the staff and business login screens,
 * bootstrapping the shared admin account on first use.
 */
export async function bootstrapAdmin(): Promise<User> {
  let admin = await prisma.user.findUnique({ where: { email: 'admin' } });
  if (!admin) {
    admin = await prisma.user.create({
      data: {
        name: 'Admin',
        email: 'admin',
        passwordHash: await bcrypt.hash('admin', 10),
        role: 'ADMIN',
        isActive: true,
      },
    });
  }
  return admin;
}

/**
 * First-run admin login. Development keeps the admin/admin shortcut. In production it is off unless
 * BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD are set, and even then it only works until that
 * account exists — after that the account signs in normally with its stored (changeable) password.
 */
export async function tryBootstrapLogin(username: string, password: string): Promise<User | null> {
  const production = process.env.NODE_ENV === 'production';
  const wantedUser = process.env.BOOTSTRAP_ADMIN_USERNAME || (production ? '' : 'admin');
  const wantedPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || (production ? '' : 'admin');
  if (!wantedUser || !wantedPassword || username !== wantedUser || password !== wantedPassword) return null;
  if (!production) return bootstrapAdmin();
  const existing = await prisma.user.findUnique({ where: { email: wantedUser } });
  if (existing) return null;
  return prisma.user.create({
    data: { name: 'Admin', email: wantedUser, passwordHash: await bcrypt.hash(wantedPassword, 10), role: 'ADMIN', isActive: true },
  });
}

/** True for internal staff roles; false for business/client accounts. */
export function isStaff(role: string): boolean {
  return role !== 'CLIENT';
}

/** Guards the internal (staff) app. Client accounts are bounced to their own portal. */
export async function requireUser(
  context: GetServerSidePropsContext
): Promise<{ user: User } | { redirect: { destination: string; permanent: false } }> {
  const cookieValue = context.req.cookies[COOKIE_NAME];
  const user = await loadUser(cookieValue ? verify(cookieValue) : null);
  if (!user) {
    return { redirect: { destination: '/login', permanent: false } };
  }
  if (!isStaff(user.role)) {
    return { redirect: { destination: '/business', permanent: false } };
  }
  // The business development team works inside the Business area, not the internal app.
  if (user.role === 'SALES' || user.role === 'BUSINESS_MANAGER') {
    return { redirect: { destination: '/business/team', permanent: false } };
  }
  return { user };
}

/**
 * Guards the business/client portal. Client accounts always belong here; ADMIN is
 * let in too (a shared super-account with a foot in both modules, by request) —
 * every other staff role is bounced to the internal app.
 */
export async function requireClient(
  context: GetServerSidePropsContext
): Promise<{ user: User } | { redirect: { destination: string; permanent: false } }> {
  const cookieValue = context.req.cookies[COOKIE_NAME];
  const user = await loadUser(cookieValue ? verify(cookieValue) : null);
  if (!user) {
    return { redirect: { destination: '/business/login', permanent: false } };
  }
  if (user.role === 'SALES' || user.role === 'BUSINESS_MANAGER') {
    return { redirect: { destination: '/business/team', permanent: false } };
  }
  if (isStaff(user.role) && user.role !== 'ADMIN') {
    return { redirect: { destination: '/dashboard', permanent: false } };
  }
  return { user };
}

/** Guards the business development workspace (leads and billing): BD accounts, plus admins. */
export async function requireBusinessTeam(
  context: GetServerSidePropsContext
): Promise<{ user: User } | { redirect: { destination: string; permanent: false } }> {
  const cookieValue = context.req.cookies[COOKIE_NAME];
  const user = await loadUser(cookieValue ? verify(cookieValue) : null);
  if (!user) {
    return { redirect: { destination: '/business/login', permanent: false } };
  }
  if (user.role === 'CLIENT') {
    return { redirect: { destination: '/business', permanent: false } };
  }
  if (user.role !== 'SALES' && user.role !== 'BUSINESS_MANAGER' && user.role !== 'ADMIN') {
    return { redirect: { destination: '/dashboard', permanent: false } };
  }
  return { user };
}
