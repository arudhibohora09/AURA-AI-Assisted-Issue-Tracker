import type { ReleaseLevel, TaskType } from '@prisma/client';

/**
 * Pure helpers for release versions, written X.Y.Z.A:
 *   X  major      structural or architectural change (a ticket a lead marked "Architectural change")
 *   Y  minor      new features, modules or enhancements that keep the core working
 *   Z  bug fix    fixes and simple changes
 *   A  patch      maintenance updates that resolve minor issues
 */

export type VersionParts = { major: number; minor: number; bugfix: number; patch: number };

export type BumpLevel = Exclude<ReleaseLevel, 'FIRST'>;

export const LEVEL_LABELS: Record<ReleaseLevel, string> = {
  FIRST: 'First release',
  MAJOR: 'Major',
  MINOR: 'Minor',
  BUGFIX: 'Bug fix',
  PATCH: 'Patch',
};

const VERSION_PATTERN = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;

export function isValidVersion(value: string): boolean {
  return VERSION_PATTERN.test(value);
}

export function parseVersion(value: string): VersionParts | null {
  const m = VERSION_PATTERN.exec(value);
  return m ? { major: Number(m[1]), minor: Number(m[2]), bugfix: Number(m[3]), patch: Number(m[4]) } : null;
}

export function formatVersion(v: VersionParts): string {
  return `${v.major}.${v.minor}.${v.bugfix}.${v.patch}`;
}

/** What each ticket type means for the version. Miscellaneous work is maintenance; fixes are Z; everything that adds something is Y. */
const TYPE_LEVEL: Record<TaskType, BumpLevel> = {
  FEATURE: 'MINOR',
  STORY: 'MINOR',
  EPIC: 'MINOR',
  IMPROVEMENT: 'MINOR',
  CHANGE_REQUEST: 'MINOR',
  BUG_FIXES: 'BUGFIX',
  ISSUE: 'BUGFIX',
  CLIENT_CONCERN: 'BUGFIX',
  MISCELLANEOUS: 'PATCH',
};

const RANK: Record<BumpLevel, number> = { MAJOR: 4, MINOR: 3, BUGFIX: 2, PATCH: 1 };

/** The level of one ticket. A ticket marked as an architectural change always counts as major. */
export function levelOfTicket(t: { taskType: TaskType; architecturalChange: boolean }): BumpLevel {
  return t.architecturalChange ? 'MAJOR' : TYPE_LEVEL[t.taskType];
}

/** The highest level in a release wins. Returns null for an empty release. */
export function levelOfRelease(tickets: { taskType: TaskType; architecturalChange: boolean }[]): BumpLevel | null {
  let best: BumpLevel | null = null;
  for (const t of tickets) {
    const level = levelOfTicket(t);
    if (!best || RANK[level] > RANK[best]) best = level;
  }
  return best;
}

/** Raising one number resets every number after it to 0. */
export function bump(current: VersionParts, level: BumpLevel): VersionParts {
  switch (level) {
    case 'MAJOR':
      return { major: current.major + 1, minor: 0, bugfix: 0, patch: 0 };
    case 'MINOR':
      return { major: current.major, minor: current.minor + 1, bugfix: 0, patch: 0 };
    case 'BUGFIX':
      return { major: current.major, minor: current.minor, bugfix: current.bugfix + 1, patch: 0 };
    case 'PATCH':
      return { major: current.major, minor: current.minor, bugfix: current.bugfix, patch: current.patch + 1 };
  }
}

/** The version a release gets: the project's start version for the first one, otherwise the latest one raised by the level. */
export function nextVersion(latest: VersionParts | null, startVersion: string, level: BumpLevel): { parts: VersionParts; level: ReleaseLevel } {
  if (!latest) return { parts: parseVersion(startVersion) ?? { major: 1, minor: 0, bugfix: 0, patch: 0 }, level: 'FIRST' };
  return { parts: bump(latest, level), level };
}
