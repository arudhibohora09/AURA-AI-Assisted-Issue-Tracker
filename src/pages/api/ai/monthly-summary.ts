import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import { BS_MONTHS, bsToAdIso, toLocalDate } from '@/lib/calendar';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { month, calendar, bsYear, bsMonth } = req.body ?? {};
  const now = new Date();
  let monthKey: string;
  let rangeStart: Date;
  let rangeEnd: Date;
  let monthLabel: string;

  if (calendar === 'BS') {
    // A Bikram Sambat month: runs from its 1st to the 1st of the next BS month (month lengths vary, 29-32 days).
    const y = Number(bsYear);
    const m = Number(bsMonth);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
      return res.status(400).json({ error: 'bsYear and bsMonth are required for the BS calendar' });
    }
    const startIso = bsToAdIso({ y, m, d: 1 });
    const endIso = bsToAdIso(m === 12 ? { y: y + 1, m: 1, d: 1 } : { y, m: m + 1, d: 1 });
    if (!startIso || !endIso) {
      return res.status(400).json({ error: 'That Bikram Sambat month is outside the supported range' });
    }
    rangeStart = toLocalDate(startIso);
    rangeEnd = toLocalDate(endIso);
    monthKey = `bs-${y}-${String(m).padStart(2, '0')}`;
    monthLabel = `${BS_MONTHS[m - 1]} ${y} BS`;
  } else {
    monthKey = typeof month === 'string' && MONTH_RE.test(month) ? month : now.toISOString().slice(0, 7);
    const [year, mon] = monthKey.split('-').map(Number);
    rangeStart = new Date(year, mon - 1, 1);
    rangeEnd = new Date(year, mon, 1);
    monthLabel = rangeStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  const completions = await prisma.taskStatusEvent.findMany({
    where: {
      toStatus: 'COMPLETED',
      changedAt: { gte: rangeStart, lt: rangeEnd },
      task: { parentTaskId: null },
    },
    select: {
      changedAt: true,
      task: { select: { name: true, taskType: true, project: { select: { name: true } } } },
    },
    orderBy: { changedAt: 'asc' },
  });

  if (completions.length === 0) {
    return res.status(200).json({
      month: monthKey,
      monthLabel,
      count: 0,
      summary: `No tickets were completed in ${monthLabel}.`,
    });
  }

  if (!isOpenAiConfigured) {
    return res.status(500).json({ error: 'No AI provider is configured (set OPENAI_API_KEY or AI_PROVIDER=ollama)' });
  }

  const projectNames = new Set(completions.map((c) => c.task.project.name));
  const lines = completions.map((c) => `- [${c.task.project.name}] ${c.task.name} (${c.task.taskType})`);

  try {
    const client = getOpenAiClient();
    const completion = await client.chat.completions.create({
      model: AI_MODEL,
      temperature: 0.4,
      messages: [
        {
          role: 'system',
          content:
            'You write a single short paragraph (3-5 sentences) summarizing a month of completed software project work ' +
            'for a project manager. Be specific about the volume and mix of work (features vs bug fixes vs client ' +
            'concerns) and call out which projects saw the most activity. Plain prose, no bullet points, no headers, ' +
            'no markdown.',
        },
        {
          role: 'user',
          content: `Tickets completed in ${monthLabel} across ${projectNames.size} project(s):\n${lines.join('\n')}`,
        },
      ],
    });

    const summary = completion.choices[0]?.message?.content?.trim();
    if (!summary) {
      return res.status(500).json({ error: 'Model returned an empty summary' });
    }

    return res.status(200).json({ month: monthKey, monthLabel, count: completions.length, summary });
  } catch (err) {
    console.error(err);
    if (err && typeof err === 'object' && 'status' in err && err.status === 429) {
      return res.status(500).json({
        error: 'The AI provider behind this app has no credits remaining. Add credits, then try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to generate summary' });
  }
}
