import type { NextApiRequest, NextApiResponse } from 'next';
import { getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import { getCurrentUser } from '@/lib/auth';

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

  const { name, rawDescription, taskType } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof rawDescription !== 'string' || !rawDescription.trim()) {
    return res.status(400).json({ error: 'name and rawDescription are required' });
  }

  try {
    const client = getOpenAiClient();
    const completion = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            'You turn a short, informal task description into a detailed, well-structured ticket for a software team. ' +
            'Respond in plain text (no markdown headers) with these sections, each on its own line(s): ' +
            'Summary, Steps to Reproduce (numbered, only if this is a bug), Expected Behavior, Actual Behavior, ' +
            'Additional Notes. If a section does not apply (e.g. this is a feature request, not a bug), omit it. Be specific and concise.',
        },
        {
          role: 'user',
          content: `Title: ${name}\nType: ${taskType || 'FEATURE'}\nDescription from reporter: ${rawDescription}`,
        },
      ],
    });

    const report = completion.choices[0]?.message?.content?.trim();
    if (!report) {
      return res.status(500).json({ error: 'Model returned an empty report' });
    }

    return res.status(200).json({ report });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to generate report' });
  }
}
