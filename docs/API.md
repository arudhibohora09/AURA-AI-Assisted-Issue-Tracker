# API Reference

All endpoints are Next.js API routes under `src/pages/api`. They use the session cookie, return JSON and respond with `401` when not signed in, `403` when the role is not allowed, and `405` for unsupported methods. Business (`CLIENT`) accounts are rejected from staff endpoints.

Bracketed segments are path parameters: `[slug]` is a project slug, `[id]` a task id.

## Auth

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Staff sign-in (also accepts the bootstrap admin) |
| POST | `/api/auth/business-login` | Client portal sign-in |
| POST | `/api/auth/signup` | Create a staff account |
| POST | `/api/auth/logout` | Clear the session cookie |

## Admin (ADMIN only)

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/admin/users` | List and create users |
| PATCH, DELETE | `/api/admin/users/[id]` | Edit or delete a user |
| POST | `/api/admin/users/[id]/reset-password` | Reset a user's password |
| GET, POST | `/api/admin/business` | List and create business accounts |
| PATCH, DELETE | `/api/admin/business/[id]` | Edit or delete a business account |
| POST | `/api/admin/business/[id]/resend-credentials` | Reissue client credentials |

## Projects

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/projects` | Create a project |
| GET, POST | `/api/projects/[slug]/members` | List and add roster members |
| PATCH, DELETE | `/api/projects/[slug]/members/[memberId]` | Change a member's role or remove them |
| POST | `/api/projects/[slug]/duplicate-check` | `{ title, description }` returns up to 3 likely duplicate bugs (`matches`). Keyword shortlist, then AI judgement; keyword-only fallback when no AI provider is set |
| POST | `/api/projects/[slug]/tasks` | Create a work item. Accepts `name`, `description`, `priority`, `taskType`, `riskLevel`, `deployTarget`, `status`, `deadline`, `assigneeIds`, `parentTaskId`, `sprintId`, `storyPoints`, `architecturalChange` (lead, project manager or admin only) |
| GET | `/api/projects/[slug]/export` | Excel export of project tickets, optional `from` and `to` |

## Sprints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/projects/[slug]/sprints` | Plan a sprint (`name`, `goal`, `startDate`, `endDate`). Lead, PM or admin |
| PATCH, DELETE | `/api/projects/[slug]/sprints/[sprintId]` | Edit or delete a sprint. Tasks are unlinked, not deleted |
| POST | `/api/projects/[slug]/sprints/[sprintId]/lifecycle` | `{ action: "start" }` or `{ action: "complete", moveTo: "backlog" or <sprintId> }`. One active sprint per project; completing moves unfinished items |
| GET | `/api/projects/[slug]/sprints/[sprintId]/import-template` | Download the Excel import template |
| POST | `/api/projects/[slug]/sprints/[sprintId]/import-tasks` | Multipart `file` (.xlsx, 10 MB max); creates work items in the sprint and returns `created` and `skipped` rows |

Import columns, in order: Title, Description, Type, Priority, Severity (bugs only), Deadline (YYYY-MM-DD), Assignees (names or emails, comma or semicolon separated), Story Points. Type defaults to `STORY`.

Creating or editing a sprint also accepts `devSubmissionDate` and `qaHandoverDate`; they must fall within the sprint and be in order (developer, then QA, then sprint end).

Reminder preferences are saved with `PATCH /api/settings` (see Profiles and settings below).

## Tasks

| Method | Path | Purpose |
|---|---|---|
| PATCH, DELETE | `/api/tasks/[id]` | Edit fields (including `sprintId`, `storyPoints` and `architecturalChange`) or delete. Changing `architecturalChange` needs a lead, project manager or admin (`403`) and is refused after the ticket has shipped in a release (`409`) |
| POST | `/api/tasks/[id]/status` | Move a task to a new status; records a status event |
| POST | `/api/tasks/[id]/comments` | Add a comment (mentions notify users) |
| POST | `/api/tasks/[id]/timelog` | Log time |
| POST | `/api/tasks/[id]/attachments` | Upload an attachment |
| POST, DELETE | `/api/tasks/[id]/presence` | Heartbeat and release the "I have this open" marker |
| POST | `/api/tasks/[id]/summarize` | AI ticket summary |
| POST | `/api/tasks/[id]/triage` | AI triage and risk suggestion |
| POST | `/api/tasks/[id]/share` | `{ projectId }`: put the ticket into a linked project too |
| PUT | `/api/projects/[slug]/links` | `{ projectIds }`: set which projects share tickets with this one (admin) |

## Chat and notifications

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/projects/[slug]/messages` | Project team chat history and send |
| POST | `/api/projects/[slug]/messages/upload` | Chat attachment upload: multipart field `image`, `video`, `audio`, `file` or `voice`, optional `body` caption; 100 MB |
| GET | `/api/projects/[slug]/socket-token` | Short-lived token for the Socket.IO connection |
| GET | `/api/notifications` | Current user's notifications |
| POST | `/api/notifications/read-all` | Mark all read |

## Business development (BD team only)

All routes below require a BD role (`SALES`, `BUSINESS_MANAGER` or `ADMIN`). Members only reach the projects, leads and clients assigned to them; managers reach all.

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/leads` | List and add leads |
| PATCH | `/api/leads/[id]` | `{ status?, ownerId?, notes? }` working fields of a lead |
| POST | `/api/leads/[id]/messages` | `{ subject, body }` reply to a lead (e-mailed when SMTP is set, always logged) |
| POST | `/api/leads/[id]/convert` | Turn a lead into a client login and portal on an existing or new project |
| POST | `/api/business/team/clients` | Create a client portal directly: `{ name, email, companyName, projectId \| newProjectName, emailLogin?, ownerId? }` |
| PATCH | `/api/business/team/clients/[id]` | `{ ownerId }` hand a client to another member (manager) |
| GET, POST | `/api/business/team/clients/[id]/messages` | The private conversation with that client |
| POST | `/api/business/team/clients/[id]/messages/upload` | Photo, video, voice note or file in that conversation |
| PATCH | `/api/business/team/concerns/[id]` | `{ action }`: `forward` (`{ title?, brief, priority?, attachmentIds? }` creates the developer ticket and copies the chosen files), `resolve`, `decline`, `reopen`. A forwarded concern can no longer be resolved by BD; its status follows the ticket |
| POST | `/api/business/team/projects/[id]/issues` | `{ title, brief, priority? }` raise a new issue for the project's developers without a client concern (ticket type Issue, lands in Backlog, notifies the project) |
| POST | `/api/business/team/projects/[id]/members` | `{ userIds }` assign BD members to a project (manager) |
| POST | `/api/business/team/projects/[id]/leads-connection` | Enable, regenerate or disable the website form key; set allowed websites (manager) |
| GET | `/api/business/team/chat-projects` | Projects whose developer chat this person can open |
| GET, POST | `/api/business/team/members` | List and add BD members (manager); `POST /api/business/team/members/[id]` `{ action: reset \| activate \| deactivate }` |
| PATCH | `/api/business/team/password` | `{ current, next }` change own password |
| GET, POST | `/api/projects/[slug]/bd-chat` | The developer / BD conversation of a project (never visible to clients) |
| POST | `/api/projects/[slug]/bd-chat/upload` | Photo, video, voice note or file in the developer chat (100 MB) |
| GET | `/api/projects/[slug]/chat-access` | Whether the caller is a lead of the project (decides which chats they get) |
| POST | `/api/public/leads/[key]` | Public contact-form endpoint of a project's website: `{ name, email, message, company?, topic? }`. Guarded by key, allowed websites, a trap field and a rate limit |

## Client portal (CLIENT accounts; an admin can preview)

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/business/concerns` | The client's own concerns and raising a new one: `{ subject, description, urgency: LOW \| NORMAL \| HIGH }`. It goes to the BD team, never to developers. Urgency HIGH becomes priority Urgent |
| PATCH | `/api/business/concerns/[id]` | Edit a concern's subject, description or urgency. Only while it is still New; once BD handles it the answer is `409` |
| POST | `/api/business/concerns/[id]/attachments` | Attach a file to the client's own concern |
| GET, POST | `/api/business/messages` | The client's conversation with the BD team (history, and send with mentions) |
| POST | `/api/business/messages/upload` | Photo, video, voice note or file in that conversation |

## Direct messages (switched off)

Person-to-person messages are built but switched off: `canDirectMessage` in `src/lib/direct.ts` always returns false, no page links to them and every route below answers `403`. They are listed so nobody is surprised by the code.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/messages/people` | Teammates a person could message |
| GET, POST | `/api/messages/threads` | My conversations; open one with `{ userId }` |
| GET, POST | `/api/messages/threads/[id]` | Messages of a thread and send |
| POST | `/api/messages/threads/[id]/upload` | Attachment in a thread |

## Billing (BD manager and admin)

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/plans` | List and create plans |
| PATCH | `/api/plans/[id]` | Edit or retire a plan (`isActive: false`); plans are never deleted |
| POST | `/api/billing/[clientId]/subscription` | `{ action: "set", planId, note? }` start, upgrade, downgrade or reactivate; `{ action: "cancel" }`. Every change is a `SubscriptionEvent` |
| POST | `/api/billing/[clientId]/invoices` | `{ currency, dueDate, notes?, items, send? }`, amounts in minor units |
| PATCH | `/api/invoices/[id]` | `{ action: "send" \| "paid" \| "void" }` |

## Development and GitHub

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/projects/[slug]/development` | The latest 15 GitHub deliveries of the project (polled by the Development page while it waits for the first ping) |
| POST | `/api/projects/[slug]/development` | `{ action }`: `prefix`, `connect`, `disconnect`, `regenerate-secret`, `smart-commits`, `start-version` (`{ version: "1.0.0.0" }`, four numbers; refused with `409` once the project has a release), `environments`. Leads, project managers and admins. The sprint form calls `prefix` and `connect` too, so the ticket key and repository can be set while planning a sprint |
| POST | `/api/webhooks/github` | The one address every connected repository posts to. Raw body is verified with the project's secret (HMAC-SHA256); repeated deliveries are ignored |

## Files and project documents

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/files` | Files I sent in project chats (and my direct messages, if enabled) |
| GET | `/api/files?project=<slug>` | Every file of a project: the document library plus the project chat, tasks, developer chat and (BD only) client files the caller may read. Each row has `source`, `by`, `where`, and for documents `category`, `description`, `canDelete` |
| POST | `/api/projects/[slug]/documents` | Multipart: one or more `file` fields, optional `category` (up to 40 characters) and `description`. Files a document into the project's library. Needs access to the project's files; 100 MB per file |
| DELETE | `/api/projects/[slug]/documents/[id]` | Remove a library document and its file. The uploader, a project manager or an admin |

## Profiles and settings

| Method | Path | Purpose |
|---|---|---|
| PATCH | `/api/settings` | The signed-in staff user's own preferences: `{ reminderLeadDays }` (1, 2, 3, 5 or 7) |
| POST, DELETE | `/api/profile/photo` | Profile photo or company logo |
| GET | `/api/avatars/[file]` | Serve a profile image |
| PATCH | `/api/business/profile` | A client's own contact details, company details and password |

## Reports and AI

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/reports/analytics-export` | Excel analytics export |
| GET | `/api/reports/client-bugs` | Client-reported bugs for a date |
| POST | `/api/ai/generate-report` | `{ title?, stepsToReproduce?, taskType?, images? }` returns a structured bug report with severity and priority. `images` is up to 3 data URLs (`data:image/png\|jpeg\|webp;base64,...`, 4 MB each); steps may be empty when an image is given. With images the vision model is used and the answer also has `issueKind` (`DUPLICATE_ENTRIES`, `UI_UX`, `FUNCTIONAL`, `OTHER`), `whatIsShown` and `findings`. Without the vision model installed it answers with the command to install it |
| GET | `/api/reports/download?type=monthly\|quarterly\|yearly\|kpi` | One-click Excel report (`year`, `month` or `quarter` as needed) |
| GET | `/api/timelog/export` | Time Log table as Excel (`project`, `assignee`, `from`, `to`) |
| POST | `/api/ai/monthly-summary` | AI summary for a month: `{ month: "YYYY-MM" }` (AD) or `{ calendar: "BS", bsYear, bsMonth }` (Bikram Sambat month) |
| POST | `/api/ai/qa-insight` | AI comparison of this and last month's QA performance |

## Files

`GET /api/uploads/[...path]` serves uploaded files after checking the caller's access, per kind of file:

- project chat and task files: members of the project
- project documents: people who can open the project's files, including its BD members
- developer chat files: people who can open that chat
- client conversation and concern files: the client and the BD team that serves them; developers never
- direct-message files: the two people in the thread

It supports byte ranges so videos and voice notes can seek. Only PDF, plain text, CSV and JSON can be opened in the browser (`?inline=1`); everything else downloads, and responses are sent with `nosniff`.
