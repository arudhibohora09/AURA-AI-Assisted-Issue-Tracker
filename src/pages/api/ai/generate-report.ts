import type { NextApiRequest, NextApiResponse } from 'next';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import { getCurrentUser } from '@/lib/auth';
import { BUG_REPORT_SYSTEM_PROMPT, buildBugReportUserPrompt, parseBugReport } from '@/lib/ai/bugReportPrompt';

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
    return res.status(500).json({ error: 'OPENAI_API_KEY is not configured' });
  }

  const { title, stepsToReproduce, taskType } = req.body ?? {};
  if (typeof stepsToReproduce !== 'string' || !stepsToReproduce.trim()) {
    return res.status(400).json({ error: 'stepsToReproduce is required' });
  }

  try {
    const client = getOpenAiClient();
    const userPrompt =
      `Type: ${taskType || 'BUG_FIXES'}\n` +
      buildBugReportUserPrompt({ steps: stepsToReproduce, title });

    const completion = await client.chat.completions.create({
      model: AI_MODEL,
      temperature: 0.3,
      max_tokens: 900,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: BUG_REPORT_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    });

    const raw = completion.choices[0]?.message?.content?.trim();
    if (!raw) {
      return res.status(500).json({ error: 'Model returned an empty response' });
    }

    const parsed = parseBugReport(raw);

    return res.status(200).json({
      title: parsed.title || title || 'Untitled ticket',
      report: parsed.report,
      severity: parsed.severity,
      priority: parsed.priority,
    });
  } catch (err) {
    console.error(err);
    if (err && typeof err === 'object' && 'status' in err && err.status === 429) {
      return res.status(500).json({
        error: 'The OpenAI account behind this app has no credits remaining. Add credits at platform.openai.com/settings/organization/billing, then try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to generate report' });
  }
}
