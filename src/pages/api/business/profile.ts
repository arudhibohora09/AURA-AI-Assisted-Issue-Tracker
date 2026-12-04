import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { EMAIL_RE, PHONE_MESSAGE, PHONE_RE, passwordProblem } from '@/lib/passwordRules';

/**
 * A business account's own profile.
 *   PATCH { profile: { name, email, phone, companyName } } -> contact + company details
 *   PATCH { password: { current, next } }                  -> change own password
 * Photos go through /api/profile/photo.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  const company = await prisma.clientProfile.findUnique({ where: { userId: user.id } });
  if (!company) return res.status(403).json({ error: 'Only business accounts have a business profile' });

  const { profile, password } = req.body ?? {};

  if (profile) {
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    const email = typeof profile.email === 'string' ? profile.email.trim() : '';
    const companyName = typeof profile.companyName === 'string' ? profile.companyName.trim() : '';
    const phone = typeof profile.phone === 'string' ? profile.phone.trim() : '';
    if (!name || !email || !companyName) return res.status(400).json({ error: 'Name, email and company name are required' });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email address does not look right' });
    if (phone && !PHONE_RE.test(phone)) return res.status(400).json({ error: PHONE_MESSAGE });

    if (email.toLowerCase() !== user.email.toLowerCase()) {
      const taken = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, id: { not: user.id } } });
      if (taken) return res.status(409).json({ error: 'That email is already used by another account' });
    }

    const [updatedUser, updatedCompany] = await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { name, email } }),
      prisma.clientProfile.update({ where: { id: company.id }, data: { companyName, phone: phone || null } }),
    ]);
    return res.status(200).json({
      profile: { name: updatedUser.name, email: updatedUser.email, phone: updatedCompany.phone ?? '', companyName: updatedCompany.companyName },
    });
  }

  if (password) {
    const { current, next } = password;
    if (typeof current !== 'string' || typeof next !== 'string') return res.status(400).json({ error: 'Current and new password are required' });
    if (!(await bcrypt.compare(current, user.passwordHash))) return res.status(400).json({ error: 'Current password is wrong' });
    const problem = passwordProblem(next);
    if (problem) return res.status(400).json({ error: problem });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ error: 'Nothing to update' });
}
