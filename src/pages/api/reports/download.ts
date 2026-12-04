import type { NextApiRequest, NextApiResponse } from 'next';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { buildReportWorkbook, resolvePeriod } from '@/lib/periodReport';
import { canSeeAllTimeLogs } from '@/lib/timeLogReport';

/**
 * GET /api/reports/download?type=monthly|quarterly|yearly|kpi
 *   monthly   &year=2026&month=10
 *   quarterly &year=2026&quarter=4
 *   yearly    &year=2026
 *   kpi       [&from=YYYY-MM-DD&to=YYYY-MM-DD]   (whole history when both are left out)
 * Optional &project=<id> limits any of them to one project. Returns an Excel workbook.
 * Business sheets (leads, revenue, clients) are included for administrators only.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const period = resolvePeriod(req.query);
  if ('error' in period) return res.status(400).json({ error: period.error });

  const projectId = typeof req.query.project === 'string' && req.query.project ? req.query.project : null;

  const workbook = await buildReportWorkbook(
    { kind: period.kind, start: period.start, end: period.end, allTime: period.allTime, projectId, includeBusiness: user.role === 'ADMIN', viewerId: canSeeAllTimeLogs(user.role) ? null : user.id },
    period.label
  );

  const stamp = period.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const filename = `aura-${period.kind}-report-${stamp}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  const buffer = await workbook.xlsx.writeBuffer();
  return res.status(200).send(Buffer.from(buffer));
}
