import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { deadlineProblem, getLinkedProjects, shareTask } from '@/lib/sharedTickets';

/** POST { projectId }: put this ticket into a linked project as well. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid task id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const task = await prisma.task.findUnique({ where: { id }, include: { clientConcern: { select: { id: true } } } });
  if (!task) return res.status(404).json({ error: 'Task not found' });
  if (task.parentTaskId) return res.status(400).json({ error: 'Sub tasks cannot be shared. Share the main ticket.' });
  // A client's concern stays in its own project, so the client's identity is never copied elsewhere.
  if (task.clientConcern || task.taskType === 'CLIENT_CONCERN') return res.status(400).json({ error: 'Client issues cannot be shared' });

  const { projectId } = req.body ?? {};
  const target = (await getLinkedProjects(task.projectId)).find((p) => p.id === projectId);
  if (!target) return res.status(400).json({ error: 'That project is not linked to this one' });
  if (task.sharedId && (await prisma.task.findFirst({ where: { sharedId: task.sharedId, projectId: target.id }, select: { id: true } }))) {
    return res.status(409).json({ error: `This ticket is already in ${target.name}` });
  }
  const problem = deadlineProblem(task.deadline, target);
  if (problem) return res.status(400).json({ error: problem });

  const copy = await shareTask(task.id, target, user);
  return res.status(201).json({ id: copy.id });
}
