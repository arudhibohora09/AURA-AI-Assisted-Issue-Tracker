import type { EnvironmentType } from '@prisma/client';

/** Pure helpers for ticket keys (AURA-42) and environments - safe to import from pages and API code alike. */

export const ENVIRONMENT_TYPES: EnvironmentType[] = ['DEVELOPMENT', 'TESTING', 'STAGING', 'PRODUCTION'];

export const ENVIRONMENT_LABELS: Record<EnvironmentType, string> = {
  DEVELOPMENT: 'Development',
  TESTING: 'Testing',
  STAGING: 'Staging',
  PRODUCTION: 'Production',
};

export const DEFAULT_ENVIRONMENTS: { name: string; type: EnvironmentType; branch: string }[] = [
  { name: 'Development', type: 'DEVELOPMENT', branch: 'develop' },
  { name: 'Staging', type: 'STAGING', branch: 'staging' },
  { name: 'Production', type: 'PRODUCTION', branch: 'main' },
];

const PREFIX_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export function isValidPrefix(value: string): boolean {
  return PREFIX_PATTERN.test(value);
}

/** Suggests a ticket prefix from a project name: its first four letters, numbered if already taken. */
export function suggestPrefix(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'PRJ';
  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}${Date.now() % 100000}`;
}

/** "AURA-42" - the project prefix plus the ticket number, or just "#42" while a project has no prefix. */
export function taskKey(prefix: string | null | undefined, number: number): string {
  return prefix ? `${prefix}-${number}` : `#${number}`;
}

/** Every ticket number mentioned as PREFIX-123 in the given texts (branch names, commit messages, PR titles). */
export function extractTicketNumbers(prefix: string, ...texts: (string | null | undefined)[]): number[] {
  const found = new Set<number>();
  const pattern = new RegExp(`(?<![A-Za-z0-9])${prefix}-(\\d{1,9})(?![0-9])`, 'gi');
  for (const text of texts) {
    if (!text) continue;
    for (const m of text.matchAll(pattern)) found.add(Number(m[1]));
  }
  return [...found];
}

/** Guesses what an environment name means when the project has not mapped it ("prod" is production). */
export function guessEnvironmentType(name: string): EnvironmentType {
  const n = name.toLowerCase();
  if (/(^|[^a-z])(prod|production|live)([^a-z]|$)/.test(n)) return 'PRODUCTION';
  if (/stag|preprod|pre-prod/.test(n)) return 'STAGING';
  if (/test|qa|uat/.test(n)) return 'TESTING';
  return 'DEVELOPMENT';
}

export type SmartCommands = { comment: string | null; minutes: number | null; done: boolean };

/** Reads "#comment ...", "#time 1h 30m" and "#done" commands from a commit message. */
export function parseSmartCommands(message: string): SmartCommands {
  const commentMatch = message.match(/#comment\s+([^\n]*?)(?=\s+#(?:time|done|comment)\b|$)/im);
  const timeMatch = message.match(/#time\s+((?:\d+(?:\.\d+)?\s*[wdhm]\s*)+)/i);
  let minutes: number | null = null;
  if (timeMatch) {
    let total = 0;
    for (const part of timeMatch[1].matchAll(/(\d+(?:\.\d+)?)\s*([wdhm])/gi)) {
      const value = Number(part[1]);
      const unit = part[2].toLowerCase();
      total += unit === 'w' ? value * 5 * 8 * 60 : unit === 'd' ? value * 8 * 60 : unit === 'h' ? value * 60 : value;
    }
    minutes = Math.round(total) || null;
  }
  return { comment: commentMatch?.[1]?.trim() || null, minutes, done: /#done\b/i.test(message) };
}
