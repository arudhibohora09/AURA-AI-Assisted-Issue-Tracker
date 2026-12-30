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

FIELDS - fill every one of them. Never leave one empty.
- "summary": 1-2 sentences: who did what, what went wrong, and why it matters to the user.
- "preconditions": accounts, roles, settings or data needed before step 1. Include only what this bug needs. Use a placeholder if unknown.
- "environment": environment, build or version, browser/device. Copy only what the notes state, otherwise "[Add environment, browser and device]".
- "steps": detailed steps to reproduce, at least 3. Each is ONE user action that starts with a verb (Open, Click, Enter...) and names the page or control. Break the notes' short lines into the separate actions a new tester would need, such as opening the page before clicking on it. Keep every action from the notes, in order, without adding features they do not mention. Add a log in step only when the notes or the feature need an account. Stop at the step where the bug appears. No numbering.
- "actualResult": what happens now, in full sentences. Include exact error text, page or URL and HTTP status when the notes give them.
- "expectedResult": what should happen instead, in full sentences. It must be the correct behaviour, never a repeat of the bug. If the notes do not state it, write the most likely expectation and add [Confirm expected behavior].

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
Return ONLY valid JSON with the fields title, summary, preconditions, environment, steps, actualResult, expectedResult, severity, priority and reason.
"reason" is one sentence explaining the severity and priority.

EXAMPLE
Tester's notes: "reset password / enter email / click send / no email comes"
{"title":"Password reset: email never arrives after requesting it","summary":"A user who asks to reset their password receives no email, so they cannot get back into their account.","preconditions":["A registered account"],"environment":"[Add environment, browser and device]","steps":["Open the login page.","Click the password reset link.","Enter the email address of a registered account.","Click Send.","Check the inbox and the spam folder."],"actualResult":"No password reset email arrives.","expectedResult":"A password reset email arrives with a link to set a new password. [Confirm expected behavior]","severity":"HIGH","priority":"HIGH","reason":"Users who forget their password are locked out of their account."}
The example shows the format only. Never copy its content into another report.`;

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
- Add these three fields to the JSON:
  "issueKind": "DUPLICATE_ENTRIES" if the main problem is repeated items, "UI_UX" if it is a layout, visual or usability problem, "FUNCTIONAL" if the screen shows something not working, otherwise "OTHER".
  "whatIsShown": one or two plain sentences saying which screen it is and what it shows.
  "findings": an array of short facts you read from the screenshot (at most 6).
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

const text = { type: "string" };
const list = { type: "array", items: { type: "string" } };

/**
 * The shape the model must answer in. Asking for each part as its own field is what guarantees the report has
 * steps, an actual result and an expected result: small local models drop sections asked for in free text.
 */
export function bugReportResponseFormat(withImages: boolean) {
  const properties: Record<string, object> = {
    title: text,
    summary: text,
    preconditions: list,
    environment: text,
    steps: { ...list, minItems: 3 },
    actualResult: text,
    expectedResult: text,
    severity: { type: "string", enum: [...SEVERITIES] },
    priority: { type: "string", enum: [...PRIORITIES] },
    reason: text,
    ...(withImages ? { issueKind: { type: "string", enum: [...ISSUE_KINDS] }, whatIsShown: text, findings: list } : {}),
  };
  return {
    type: "json_schema" as const,
    json_schema: { name: "bug_report", strict: true, schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } },
  };
}

const lines = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : [])
    .map((v) => String(v).replace(/^\s*(?:\d+[.)]|-)\s*/, "").trim())
    .filter(Boolean);

/** Lays the fields out as the plain-text report the Description editor shows. */
function composeReport(data: Record<string, unknown>): string {
  const one = (value: unknown, placeholder: string) => String(value ?? "").trim() || placeholder;
  const bullets = (values: string[]) => values.map((v) => `- ${v}`).join("\n");
  const findings = lines(data.findings);
  const steps = lines(data.steps);
  return [
    ["Summary", one(data.summary, "[Add a summary]")],
    ["Preconditions", bullets(lines(data.preconditions)) || "[Add preconditions]"],
    ["Environment", one(data.environment, "[Add environment, browser and device]")],
    ["Steps to Reproduce", steps.map((v, i) => `${i + 1}. ${v}`).join("\n") || "[Add the steps]"],
    ["Actual Result", one(data.actualResult, "[Add what happens]")],
    ...(findings.length ? [["Screenshot Findings", bullets(findings)]] : []),
    ["Expected Result", one(data.expectedResult, "[Add what should happen]")],
  ]
    .map(([heading, body]) => `${heading}:\n${body}`)
    .join("\n\n");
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
    report: data.steps || data.actualResult || data.expectedResult ? composeReport(data) : String(data.report ?? data.description ?? "").trim(),
    severity: pick(data.severity, SEVERITIES, "MEDIUM"),
    priority: pick(data.priority, PRIORITIES, "NORMAL"),
    reason: String(data.reason ?? "").trim(),
    issueKind: pick(data.issueKind, ISSUE_KINDS, "OTHER"),
    whatIsShown: String(data.whatIsShown ?? "").trim(),
    findings: Array.isArray(data.findings) ? data.findings.map((f) => String(f).trim()).filter(Boolean).slice(0, 6) : [],
  };
}
