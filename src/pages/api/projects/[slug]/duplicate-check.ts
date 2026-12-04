import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { AI_MODEL, getOpenAiClient, isOpenAiConfigured } from '@/lib/openai';
import {
  DUPLICATE_SYSTEM_PROMPT,
  buildDuplicateUserPrompt,
  parseDuplicateMatches,
  rankByOverlap,
  stripHtml,
  type DuplicateCandidate,
  type DuplicateMatch,
} from '@/lib/duplicates';

const CANDIDATE_POOL = 300; // most recent bug-type tickets considered
const SHORTLIST = 40; // how many go to the model after keyword ranking
const MIN_KEYWORD_SCORE = 0.12; // below this a ticket is not even shown to the model
const KEYWORD_ONLY_SCORE = 0.3; // threshold when no AI provider is configured

/** POST { title, description } -> { matches: [...] }. Never blocks filing: failures return an empty list. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const { title, description } = req.body ?? {};
  const query = {
    title: typeof title === 'string' ? title.trim() : '',
    body: typeof description === 'string' ? stripHtml(description) : '',
  };
  if (query.title.length < 6 && query.body.length < 20) return res.status(200).json({ matches: [] });

  const tasks = await prisma.task.findMany({
    where: { projectId: project.id, parentTaskId: null, taskType: { in: ['BUG_FIXES', 'CLIENT_CONCERN', 'ISSUE'] }, clientConcern: { is: null } },
    orderBy: { createdAt: 'desc' },
    take: CANDIDATE_POOL,
    select: { id: true, number: true, name: true, status: true, description: true },
  });
  const candidates: DuplicateCandidate[] = tasks.map((t) => ({
    id: t.id,
    number: t.number,
    name: t.name,
    status: t.status,
    excerpt: stripHtml(t.description).slice(0, 240),
  }));

  const shortlist = rankByOverlap(query, candidates)
    .filter((c) => c.score >= MIN_KEYWORD_SCORE)
    .slice(0, SHORTLIST);
  if (shortlist.length === 0) return res.status(200).json({ matches: [] });

  const keywordMatches = (): DuplicateMatch[] =>
    shortlist
      .filter((c) => c.score >= KEYWORD_ONLY_SCORE)
      .slice(0, 3)
      .map(({ score, ...c }) => ({ ...c, confidence: score >= 0.5 ? 'high' : 'medium', reason: 'Shares many of the same words.', source: 'keyword' }));

  if (!isOpenAiConfigured) return res.status(200).json({ matches: keywordMatches() });

  try {
    const completion = await getOpenAiClient().chat.completions.create({
      model: AI_MODEL,
      temperature: 0,
      max_tokens: 400,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: DUPLICATE_SYSTEM_PROMPT },
        { role: 'user', content: buildDuplicateUserPrompt(query, shortlist) },
      ],
    });
    const raw = completion.choices[0]?.message?.content?.trim() ?? '';
    return res.status(200).json({ matches: parseDuplicateMatches(raw, shortlist) });
  } catch (err) {
    console.error('duplicate-check failed, falling back to keyword matches', err);
    return res.status(200).json({ matches: keywordMatches() });
  }
}
