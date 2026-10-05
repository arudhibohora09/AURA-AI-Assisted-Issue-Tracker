# Architecture

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (Pages Router, Turbopack), React 19, TypeScript |
| Database | PostgreSQL via Prisma 7 with the `@prisma/adapter-pg` driver adapter |
| Real-time | Socket.IO 4 in a separate Node process (`server/socket-server.js`) |
| AI | `openai` SDK; provider is OpenAI (`gpt-4o-mini`) or a local Ollama server |
| Spreadsheets | ExcelJS (exports, sprint import and template) |
| Uploads | `formidable`, stored on local disk under `uploads/` |
| Rich text | `isomorphic-dompurify` for sanitising HTML descriptions |
| Calendar | `nepali-date-converter` for AD to BS conversion |
| Styling | Inline style objects plus `src/styles/globals.css`; aura brand palette in `src/lib/theme.ts`; Unbounded (headings) and Inter (body) from Google Fonts |

## Folder layout

```
prisma/            schema.prisma, migrations/, seed scripts
server/            socket-server.js (chat relay, runs outside the Next build)
uploads/           user-uploaded files (not served directly; see /api/uploads)
src/pages/         pages and API routes (Pages Router)
  api/             HTTP endpoints, see docs/API.md
  admin/           user admin and business directory (ADMIN only)
  business/        client portal
  projects/[slug]/ board, tasks, sprints, bugs, chat, team, clients
src/components/    AppShell, BusinessShell, chat panels, RichTextEditor, DateInput, charts...
src/hooks/         useCalendarMode (AD/BS preference)
src/lib/           business logic and helpers (see below)
```

## Key library modules (`src/lib`)

| File | Responsibility |
|---|---|
| `auth.ts` | Signed session cookie, `getCurrentUser`, `requireUser` (staff guard), `requireClient` (portal guard), admin bootstrap |
| `statusFlow.ts` | The 11 task statuses, labels, board column order, colours |
| `taskTypes.ts` | Work item types, labels, colours, `isBugType` (pure, client-safe) |
| `sprints.ts`, `sprintStatus.ts` | Sprint permissions, progress and points summaries, deadline badge (the latter is client-safe) |
| `burndown.ts` | Burndown series from completion dates (pure) |
| `calendar.ts` | AD/BS conversion and formatting (pure) |
| `taskImport.ts` | Excel import column layout and validation lists |
| `projectAnalytics.ts`, `taskStatusDates.ts`, `clientBugs.ts` | Analytics computed live from status history |
| `chat.ts`, `clientChat.ts` | Project access rules, socket tokens, broadcast to the socket server |
| `presence.ts` | Ticket presence with a 45 s expiry and 15 s heartbeat |
| `mentions.ts`, `notify.ts` | `@name` parsing and notification creation |
| `openai.ts`, `ai/bugReportPrompt.ts` | AI client selection and prompts |
| `attachments.ts`, `richText.ts`, `passwords.ts` | Upload helpers, HTML sanitising, password generation |

## Authentication and authorisation

- Sessions are a cookie `session=<userId>.<HMAC-SHA256>` signed with `SESSION_SECRET`, HttpOnly, SameSite=Lax, 30 days.
- Staff pages call `requireUser`; clients are redirected to `/business`. The portal calls `requireClient`; `ADMIN` may enter both, other staff are redirected out.
- API routes call `getCurrentUser` and then check roles. Business accounts are rejected from staff endpoints with `isStaff`.
- Sprint management (create, edit, delete, start, complete) is allowed for `ADMIN`, `PROJECT_MANAGER`, or a project `LEAD` (`canManageSprints`).
- Project chat access: once a project has any roster members, only members can use its chat; an empty roster is open to all active staff.

## Real-time chat

1. The browser asks `GET /api/projects/[slug]/socket-token` for a short-lived (5 minute) HMAC token.
2. It connects to the socket server and joins the project room after the token is verified.
3. When a message is posted through the Next.js API, the API calls the socket server's `POST /internal/broadcast` with the `x-internal-secret` header, and the server emits to the room.
4. If the socket server is down, broadcasts fail silently and the client polling fallback picks messages up.

`verifySocketToken` in the socket server duplicates `signSocketToken` in `src/lib/chat.ts` because the server runs outside the TypeScript build. Keep them in sync.

## AI features

`src/lib/openai.ts` picks the provider from `AI_PROVIDER`. Endpoints return a clear error when no provider is configured. Features: bug-report generation from steps to reproduce, ticket summary, triage with a suggested risk level, monthly summary, QA insight.

## Design conventions

- **Computed, not stored:** sprint progress, velocity, burndown, QA metrics and resolution times are always derived from current task status and `TaskStatusEvent` history.
- **Dates are stored as AD.** The BS calendar is a display and input layer only (`DateInput`, `useFormatDate`).
- **Pure helper files** (`sprintStatus.ts`, `taskTypes.ts`, `calendar.ts`, `burndown.ts`) import nothing server-only so client components can use them.
- Pages fetch data in `getServerSideProps` and serialise dates to ISO strings.
