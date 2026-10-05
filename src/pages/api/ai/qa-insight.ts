import type { NextApiRequest, NextApiResponse } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import { getPeriodStats, getProjectAnalyticsData, monthRange } from '@/lib/projectAnalytics';

const DEFAULT_QUESTION = "Give me a quick, plain-English insight comparing this month's QA performance to last month.";

function fmtDays(days: number | null): string {
  return days !== null ? `${days.toFixed(1)} days` : 'n/a';
}

function fmtRate(rate: number | null): string {
  return rate !== null ? `${rate.toFixed(0)}%` : 'n/a';
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  if (!isOpenAiConfigured) {
    return res.status(500).json({ error: 'No AI provider is configured (set OPENAI_API_KEY or AI_PROVIDER=ollama)' });
  }

  const { question } = req.body ?? {};
  const q = typeof question === 'string' && question.trim() ? question.trim() : DEFAULT_QUESTION;

  const now = new Date();
  const presentRange = { start: monthRange(now.getFullYear(), now.getMonth()).start, end: now };
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthRange = monthRange(lastMonth.getFullYear(), lastMonth.getMonth());

  const { projectAnalytics, bugRows } = await getProjectAnalyticsData();
  const [present, previous] = await Promise.all([
    getPeriodStats(presentRange, bugRows),
    getPeriodStats(lastMonthRange, bugRows),
  ]);

  if (projectAnalytics.length === 0) {
    return res.status(200).json({ insight: 'There are no projects yet — nothing to analyze.' });
  }

  const presentLabel = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const previousLabel = lastMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const projectLines = projectAnalytics.map((p) => {
    const successRate = p.completed + p.reverted > 0 ? (p.completed / (p.completed + p.reverted)) * 100 : null;
    return (
      `- ${p.name}: ${p.completed} success, ${p.reverted} failure, ${p.inProgress} in progress ` +
      `(${p.total} total), success rate ${fmtRate(successRate)}, avg bug resolution ${fmtDays(p.avgBugResolutionDays)}`
    );
  });

  const context = [
    `Per-project ticket outcomes (current status):`,
    ...projectLines,
    '',
    `${previousLabel} (full month, all projects): ${previous.completed} completed, ${previous.reverted} reverted, ` +
      `success rate ${fmtRate(previous.successRate)}, avg bug resolution ${fmtDays(previous.avgBugResolutionDays)}.`,
    `${presentLabel} (month-to-date, all projects): ${present.completed} completed, ${present.reverted} reverted, ` +
      `success rate ${fmtRate(present.successRate)}, avg bug resolution ${fmtDays(present.avgBugResolutionDays)}.`,
  ].join('\n');

  try {
    const client = getOpenAiClient();
    const completion = await client.chat.completions.create({
      model: AI_MODEL,
      temperature: 0.5,
      messages: [
        {
          role: 'system',
          content:
            'You are a QA operations analyst answering a question about a software team\'s QA data for their dashboard. ' +
            'Answer the question directly and specifically in 2-4 sentences, citing real numbers from the data given. ' +
            'Plain prose, no markdown, no bullet points, confident tone. If the data given cannot answer the question, say so briefly.',
        },
        {
          role: 'user',
          content: `${context}\n\nQuestion: ${q}`,
        },
      ],
    });

    const insight = completion.choices[0]?.message?.content?.trim();
    if (!insight) {
      return res.status(500).json({ error: 'Model returned an empty answer' });
    }

    return res.status(200).json({ insight, question: q });
  } catch (err) {
    console.error(err);
    if (err && typeof err === 'object' && 'status' in err && err.status === 429) {
      return res.status(500).json({
        error: 'The AI provider behind this app has no credits remaining. Add credits, then try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to generate an answer' });
  }
}
