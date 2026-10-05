import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  if (!isOpenAiConfigured) {
    return res.status(500).json({ error: 'OPENAI_API_KEY is not configured' });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  try {
    const client = getOpenAiClient();
    const completion = await client.chat.completions.create({
      model: AI_MODEL,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            'You summarize software project tasks for a project manager in one concise sentence. Be specific, no fluff.',
        },
        {
          role: 'user',
          content: `Task: ${task.name}\nDescription: ${task.description || '(no description provided)'}`,
        },
      ],
    });

    const summary = completion.choices[0]?.message?.content?.trim();
    if (!summary) {
      return res.status(500).json({ error: 'Model returned an empty summary' });
    }

    const updated = await prisma.task.update({
      where: { id },
      data: { aiSummary: summary },
    });

    return res.status(200).json({ aiSummary: updated.aiSummary });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to generate summary' });
  }
}
