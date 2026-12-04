// Prompt + parser for POST /api/ai/generate-report.
// Turns a tester's rough "steps to reproduce" into a clean, developer-ready bug report.

export const SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

export type Severity = (typeof SEVERITIES)[number];
export type Priority = (typeof PRIORITIES)[number];

export const ISSUE_KINDS = ["DUPLICATE_ENTRIES", "UI_UX", "FUNCTIONAL", "OTHER"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

export type GeneratedBugReport = {
  title: string;
  report: string; // goes into the Description editor
  severity: Severity;
  priority: Priority;
  reason: string; // one line explaining severity + priority
  /** Only filled when screenshots were read. */
  issueKind: IssueKind;
  whatIsShown: string; // one or two sentences about what the screenshot shows
  findings: string[]; // short facts read from the screenshot
};

export const BUG_REPORT_SYSTEM_PROMPT = `You are a senior QA engineer. You turn a tester's rough notes into a clear bug report that a developer can act on without asking questions.

GROUND RULES
- Use only facts from the notes. Never invent error messages, URLs, versions, environments, emails or root causes.
- When something important is missing, write a placeholder in square brackets, for example [Add exact error message]. Do not guess.
- Fix spelling and grammar. Use short, plain sentences.
- Keep the product's own terms (for example EO, Delegate), but make clear who does what.

TITLE
- At most 12 words, in the form "<Feature>: <what goes wrong> <when>".
- Describe the real symptom. Do not use words like "loop", "crash" or "broken" unless the notes show exactly that.

REPORT - plain text, these sections in this order, each heading on its own line:

Summary:
1-2 sentences: who did what, what went wrong, and why it matters to the user.

Preconditions:
Accounts, roles, settings or data needed before step 1. Use a placeholder if unknown.

Environment:
Environment, build or version, browser/device. Copy only what the notes state. For anything not stated write a placeholder such as [Add environment: dev, staging or production] and never pick one yourself.

Steps to Reproduce:
- Numbered list. Each step is ONE user action that starts with a verb (Log in, Click, Open...).
- A system response is NOT a step. Put it in parentheses at the end of the step that caused it.
  Example: notes "Delete account / Now, redirects to login page" become
  "3. Delete the Delegate account. (User is logged out and sent to the login page.)"
- Keep every distinct action from the notes, in the same order. Only merge steps that are exact repeats; never drop a step.
- Stop at the step where the bug appears.

Actual Result:
What happens, including the exact error text, page or URL, and HTTP status when the notes give them; otherwise placeholders.

Expected Result:
What should happen instead. If the notes do not state it, write the most likely expectation and add [Confirm expected behavior].

SEVERITY (impact on the user)
- CRITICAL: data loss, security or payment issue, app crash, or a core flow blocked for everyone with no workaround.
- HIGH: a core flow is blocked or wrong for many users, or the workaround is hard to find.
- MEDIUM: a feature behaves incorrectly but a reasonable workaround exists.
- LOW: cosmetic, text, or minor UX issue.

PRIORITY (how soon to fix)
- URGENT: CRITICAL severity, or blocks a release or a client.
- HIGH: HIGH severity, or affects login, sign-up, payments, or account access.
- NORMAL: MEDIUM severity with a workaround.
- LOW: LOW severity.

OUTPUT
Return ONLY valid JSON, no markdown fences:
{"title": string, "report": string, "severity": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "priority": "LOW"|"NORMAL"|"HIGH"|"URGENT", "reason": string}
"reason" is one sentence explaining the severity and priority. Use \\n for line breaks inside "report".`;

/** Added to the system prompt only when screenshots are attached. */
export const SCREENSHOT_ADDENDUM = `

SCREENSHOTS
The tester attached one or more screenshots. Read them carefully together with the notes.
- Describe only what is visible. Quote any on-screen error text exactly. Never invent text, numbers, names or causes that you cannot see.
- Look for these problems and name the ones you actually see:
  * Duplicate entries: the same row, card, item or record shown more than once in a list, table or dropdown. Name what repeats and how many times.
  * Layout and UI problems: overlapping or cut-off text, misaligned elements, uneven spacing, elements hidden behind others, broken or missing images or icons.
  * UX problems: confusing or misleading labels, missing feedback, empty states without a message, inconsistent buttons or colours, unreadable contrast.
  * Visible errors: error banners, red validation messages, blank screens, loading states that never finish.
- If the notes and the screenshot disagree, trust the screenshot for what is shown and the notes for what the tester did.
- If the notes are empty, write the steps as a placeholder: [Add the steps that lead to this screen].
- Add a section to the report, directly after "Actual Result:":

Screenshot Findings:
A short bulleted list of the facts you read from the screenshot, one per line, each starting with "- ".

- Add these three fields to the JSON:
  "issueKind": "DUPLICATE_ENTRIES" if the main problem is repeated items, "UI_UX" if it is a layout, visual or usability problem, "FUNCTIONAL" if the screen shows something not working, otherwise "OTHER".
  "whatIsShown": one or two plain sentences saying which screen it is and what it shows.
  "findings": an array of the same short facts as in the Screenshot Findings section (at most 6).
- Severity for a UI or duplicate-entry problem: LOW for cosmetic, MEDIUM when it confuses users or shows wrong data, HIGH when it blocks a task.`;

export function buildBugReportUserPrompt(input: {
  steps: string;
  title?: string;
  projectName?: string;
  imageCount?: number;
}): string {
  return [
    input.projectName ? `Project: ${input.projectName}` : "",
    input.title?.trim() ? `Tester's title (may be improved): ${input.title.trim()}` : "",
    input.imageCount ? `Screenshots attached: ${input.imageCount}` : "",
    "Tester's notes:",
    '"""',
    input.steps.trim() || "(none: the tester gave only a screenshot)",
    '"""',
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parses the model's reply safely; falls back to sane defaults instead of throwing. */
export function parseBugReport(raw: string): GeneratedBugReport {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(cleaned);
  } catch {
    // Model did not return JSON: keep its text as the report so nothing is lost.
    return { title: "", report: raw.trim(), severity: "MEDIUM", priority: "NORMAL", reason: "", issueKind: "OTHER", whatIsShown: "", findings: [] };
  }

  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => {
    const v = String(value ?? "").toUpperCase();
    return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  };

  return {
    title: String(data.title ?? "").trim(),
    report: String(data.report ?? data.description ?? "").trim(),
    severity: pick(data.severity, SEVERITIES, "MEDIUM"),
    priority: pick(data.priority, PRIORITIES, "NORMAL"),
    reason: String(data.reason ?? "").trim(),
    issueKind: pick(data.issueKind, ISSUE_KINDS, "OTHER"),
    whatIsShown: String(data.whatIsShown ?? "").trim(),
    findings: Array.isArray(data.findings) ? data.findings.map((f) => String(f).trim()).filter(Boolean).slice(0, 6) : [],
  };
}
