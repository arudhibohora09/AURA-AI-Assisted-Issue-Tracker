import type { NextApiRequest, NextApiResponse } from 'next';
import { RiskLevel } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';

const VALID_RISK_LEVELS = new Set<string>(Object.values(RiskLevel));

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
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You triage software project tasks. Respond with strict JSON of the shape ' +
            '{"riskLevel": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL", "reason": string}. ' +
            'Base the risk level on scope, ambiguity, and blast radius implied by the task, ' +
            'not just its stated priority. Keep "reason" to one sentence.',
        },
        {
          role: 'user',
          content: `Task: ${task.name}\nDescription: ${task.description || '(no description provided)'}\nType: ${task.taskType}\nPriority: ${task.priority}\nStatus: ${task.status}`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      return res.status(500).json({ error: 'Model returned an empty response' });
    }

    const parsed = JSON.parse(raw) as { riskLevel?: string; reason?: string };
    if (!parsed.riskLevel || !VALID_RISK_LEVELS.has(parsed.riskLevel)) {
      return res.status(500).json({ error: 'Model returned an unrecognized risk level' });
    }

    const updated = await prisma.task.update({
      where: { id },
      data: { riskLevel: parsed.riskLevel as RiskLevel },
    });

    if (updated.sharedId) {
      await prisma.task.updateMany({ where: { sharedId: updated.sharedId }, data: { riskLevel: updated.riskLevel } });
    }

    return res.status(200).json({ riskLevel: updated.riskLevel, reason: parsed.reason });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Failed to triage task' });
  }
}
