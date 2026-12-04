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
  business/        client portal (/business) and the BD team area (/business/team)
  projects/[slug]/ board, tasks, sprints, bugs, chat, team, development, client-issues, files
src/components/    AppShell, BusinessShell, chat panels, RichTextEditor, DateInput, charts...
src/hooks/         useCalendarMode (AD/BS), useProjectChat, useClientChat, useProjectPresenceSocket, useTaskPresence, useRowNav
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
| `chatFiles.ts` | Pure helpers shared by every chat box: upload kinds, size cap (100 MB), file icons, link detection, the shared-file type |
| `projectFiles.ts` | Who may see which files of a project, and the aggregation behind the Files page |
| `bdChannel.ts` | The developer and BD conversation: who can open it, who to notify |
| `clientDesk.ts`, `clientPortal.ts`, `concernSync.ts`, `concernTypes.ts`, `clientIssueStatus.ts` | Client desk access, creating a client portal, keeping a concern in step with its developer ticket, the three client-facing states |
| `businessAccess.ts`, `leadTypes.ts`, `leadIntake.ts` | BD scoping (managers see all, members see assigned), BD roles, the public contact-form intake |
| `github.ts`, `devKeys.ts`, `devAccess.ts` | GitHub webhook processing, ticket keys and smart commits, who may configure a project |
| `versions.ts`, `releases.ts` | Release versions `X.Y.Z.A`: the pure rules (which ticket type raises which number, the highest level wins, raising one number resets those after it) and the code that creates a `Release` when `github.ts` identifies a production release |
| `billing.ts`, `billingTypes.ts`, `invoiceMail.ts`, `mailer.ts` | Plans, subscriptions, invoices and outgoing e-mail |
| `sprintMilestones.ts`, `reminders.ts`, `workspaceSettings.ts` | The three sprint hand-off dates and their 5 day, 3 day and same-day alerts; lazy reminder creation when the bell checks (every 5 minutes at most, de-duplicated); the single row of workspace settings (reminder rules, default calendar, week start) |
| `presence.ts` | Ticket presence with a 45 s expiry and 15 s heartbeat |
| `passwordRules.ts`, `profileData.ts`, `avatars.ts` | Password rule (8 characters, a number and a symbol), the profile shape on the Settings page, profile photo storage |
| `periodReport.ts`, `timeLogReport.ts`, `timeLogTypes.ts` | Monthly, quarterly, yearly and KPI workbooks; the Time Log table and the 480-minute day |
| `duplicates.ts` | Keyword shortlist and AI judgement for the duplicate-bug warning |
| `projectLeads.ts`, `projectTeam.ts`, `slug.ts` | Who to notify about project events (the leads, else admins and project managers); who may change a project roster (admins and project managers fully, a lead for developers and QA); project slugs |
| `mentions.ts`, `notify.ts` | `@name` parsing and notification creation |
| `openai.ts`, `ai/bugReportPrompt.ts` | AI client selection and prompts |
| `attachments.ts`, `richText.ts`, `passwords.ts` | Upload helpers, HTML sanitising, temporary password generation |

## Main components (`src/components`)

| Component | Used for |
|---|---|
| `AppShell`, `BusinessShell`, `BusinessTeamShell`, `SiteLayout` | The staff app, the client portal, the BD team area and the public pages |
| `ChatComposer`, `ChatMessageList`, `chat/` | The one message box and renderer used by every conversation |
| `ProjectChatPanel`, `ChatDock`, `BdChatPanel`, `BdChatHead`, `ClientChatPanel`, `ClientChatHead` | The project chat, the developer and BD chat and the client conversation, and the chat heads that follow you |
| `FilesBrowser` | The Files page |
| `SprintStagePicker`, `SprintItems`, `SprintGithubLink`, `BurndownChart` | Sprint forms and pages; `SprintGithubLink` is the GitHub box on the new-sprint form |
| `DevelopmentPanel` | A ticket's Development tab |
| `RichTextEditor`, `DateInput`, `CalendarToggle`, `PriorityFlag`, `StatusDot`, `Avatar`, `PhotoUpload`, `NotificationBell`, `ProfileMenu` | Shared form and display parts |
| `InvoiceDocument` | The printable invoice |

## Authentication and authorisation

- Sessions are a cookie `session=<userId>.<HMAC-SHA256>` signed with `SESSION_SECRET`, HttpOnly, SameSite=Lax, 30 days.
- Staff pages call `requireUser`; clients are redirected to `/business`. The portal calls `requireClient`; `ADMIN` may enter both, other staff are redirected out.
- API routes call `getCurrentUser` and then check roles. Business accounts are rejected from staff endpoints with `isStaff`.
- Sprint management (create, edit, delete, start, complete) is allowed for `ADMIN`, `PROJECT_MANAGER`, or a project `LEAD` (`canManageSprints`).
- Project chat and files access: once a project has any roster members, only members can use its chat; an empty roster is open to all active staff.
- BD scoping (`businessAccess.ts`): managers and admins see every project, lead and client; members see only assigned projects, their own leads and their own clients. The business area is guarded by `requireBusinessTeam`.
- The developer and BD chat (`canUseBdChannel`) is open to admins, project managers, BD people on the project and project members; clients can never open it.

## Conversations and files

Four separate conversations exist, each with its own audience: the project chat, the developer and BD chat, the client conversation, and ticket comments. They all use one message box (`ChatComposer`) and one renderer (`MessageBody` and `AttachmentView` in `src/components/chat`), so mentions, photos, videos, files, voice notes and links behave the same everywhere.

Files are written to `uploads/<project id>/...` (documents in `.../docs/`, task files in `.../tasks/<task id>/`, direct messages in `uploads/direct/<thread>/`) and are never served statically. `GET /api/uploads/[...path]` looks the path up in the right attachment table, applies that source's access rule, supports byte ranges and only allows PDF, text, CSV and JSON to open inline. The Files page (`projectFiles.ts`) reads all attachment tables at request time and filters by the viewer's rights.

Privacy boundary: a client's conversation and concerns are visible only to the client and the BD team that serves them. When BD forwards a concern, a new ticket is created from BD's own brief and the chosen files are **copied**, so developers never need access to the client's data.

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
