export type MentionableUser = { id: string; name: string };

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function extractMentionedUserIds(body: string, users: MentionableUser[]): string[] {
  const matched = new Set<string>();
  for (const user of users) {
    const pattern = new RegExp(`@${escapeRegExp(user.name)}\\b`, 'i');
    if (pattern.test(body)) matched.add(user.id);
  }
  return [...matched];
}

type Segment = { text: string; isMention: boolean };

export function splitMentions(body: string, users: MentionableUser[]): Segment[] {
  const names = users.map((u) => u.name).sort((a, b) => b.length - a.length);
  if (names.length === 0) return [{ text: body, isMention: false }];

  const pattern = new RegExp(`@(?:${names.map(escapeRegExp).join('|')})\\b`, 'gi');
  const segments: Segment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(body)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: body.slice(lastIndex, match.index), isMention: false });
    }
    segments.push({ text: match[0], isMention: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < body.length) {
    segments.push({ text: body.slice(lastIndex), isMention: false });
  }
  return segments;
}
