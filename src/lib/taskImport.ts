import { TaskPriority, TaskType, RiskLevel } from '@prisma/client';

/** Column order for both the downloadable template and what the importer expects to read. */
export const IMPORT_HEADERS = ['Title', 'Description', 'Type', 'Priority', 'Severity (bugs only)', 'Deadline (YYYY-MM-DD)', 'Assignees', 'Story Points'] as const;

export const VALID_TYPES = Object.values(TaskType) as string[];
export const VALID_PRIORITIES = Object.values(TaskPriority) as string[];
export const VALID_RISK_LEVELS = Object.values(RiskLevel) as string[];

/** Assignees cell is a comma or semicolon separated list of names or emails. */
export function splitAssigneeTokens(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map((t) => t.trim())
    .filter(Boolean);
}
