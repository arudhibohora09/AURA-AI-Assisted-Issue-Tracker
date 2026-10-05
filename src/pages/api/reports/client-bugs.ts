import type { NextApiRequest, NextApiResponse } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { getClientBugsForDate } from '@/lib/clientBugs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { date } = req.query;
  const dateStr = typeof date === 'string' && DATE_RE.test(date) ? date : new Date().toISOString().slice(0, 10);
  const bugs = await getClientBugsForDate(new Date(`${dateStr}T00:00:00`));

  return res.status(200).json({ date: dateStr, bugs });
}
