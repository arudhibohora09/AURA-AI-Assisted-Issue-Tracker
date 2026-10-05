// Pure helpers for duplicate-bug detection — no Prisma or OpenAI imports, so they are easy to test.

export type DuplicateCandidate = {
  id: string;
  number: number;
  name: string;
  status: string;
  excerpt: string;
};

export type DuplicateMatch = DuplicateCandidate & {
  confidence: 'high' | 'medium';
  reason: string;
  source: 'ai' | 'keyword';
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'when', 'then',
  'it', 'its', 'this', 'that', 'not', 'no', 'i', 'we', 'you', 'click', 'page', 'user', 'after', 'before', 'from', 'by', 'as', 'if',
]);

export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

export function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
  );
}

/** Jaccard-style overlap in [0, 1]; the title counts double so a matching headline outranks a long body. */
export function overlapScore(query: { title: string; body: string }, candidate: { name: string; excerpt: string }): number {
  const q = tokenize(`${query.title} ${query.title} ${query.body}`);
  const c = tokenize(`${candidate.name} ${candidate.name} ${candidate.excerpt}`);
  if (q.size === 0 || c.size === 0) return 0;
  let shared = 0;
  for (const w of q) if (c.has(w)) shared++;
  return shared / (q.size + c.size - shared);
}

export function rankByOverlap<T extends { name: string; excerpt: string }>(query: { title: string; body: string }, candidates: T[]): (T & { score: number })[] {
  return candidates.map((c) => ({ ...c, score: overlapScore(query, c) })).sort((a, b) => b.score - a.score);
}

export const DUPLICATE_SYSTEM_PROMPT =
  'You compare a newly drafted bug report against a list of existing tickets from the same project and find true duplicates. ' +
  'Two tickets are duplicates only if they describe the same underlying defect (same symptom in the same feature), not just the same area of the app. ' +
  'Ignore wording differences. Respond with JSON only: {"matches":[{"number":<ticket number>,"confidence":"high"|"medium","reason":"<one short sentence>"}]}. ' +
  'Return at most 3 matches, best first. If nothing is a genuine duplicate return {"matches":[]}. Never invent ticket numbers.';

export function buildDuplicateUserPrompt(query: { title: string; body: string }, candidates: DuplicateCandidate[]): string {
  const list = candidates.map((c) => `#${c.number} [${c.status}] ${c.name} — ${c.excerpt}`).join('\n');
  return `NEW REPORT\nTitle: ${query.title}\nDetails: ${query.body.slice(0, 1200)}\n\nEXISTING TICKETS\n${list}`;
}

export function parseDuplicateMatches(raw: string, candidates: DuplicateCandidate[]): DuplicateMatch[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const matches = (parsed as { matches?: unknown })?.matches;
  if (!Array.isArray(matches)) return [];

  const byNumber = new Map(candidates.map((c) => [c.number, c]));
  const out: DuplicateMatch[] = [];
  for (const m of matches) {
    const item = m as { number?: unknown; confidence?: unknown; reason?: unknown };
    const candidate = typeof item.number === 'number' ? byNumber.get(item.number) : undefined;
    if (!candidate || out.some((o) => o.id === candidate.id)) continue; // drops hallucinated numbers and repeats
    out.push({
      ...candidate,
      confidence: item.confidence === 'high' ? 'high' : 'medium',
      reason: typeof item.reason === 'string' ? item.reason.slice(0, 200) : 'Looks like the same problem.',
      source: 'ai',
    });
    if (out.length === 3) break;
  }
  return out;
}
