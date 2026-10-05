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
| POST | `/api/projects/[slug]/tasks` | Create a work item. Accepts `name`, `description`, `priority`, `taskType`, `riskLevel`, `deployTarget`, `status`, `deadline`, `assigneeIds`, `parentTaskId`, `sprintId`, `storyPoints` |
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

| PATCH | `/api/settings` | The signed-in staff user's own preferences: `{ reminderLeadDays }` (1, 2, 3, 5 or 7) |

Creating or editing a sprint also accepts `devSubmissionDate` and `qaHandoverDate`; they must fall within the sprint and be in order (developer, then QA, then sprint end).

## Tasks

| Method | Path | Purpose |
|---|---|---|
| PATCH, DELETE | `/api/tasks/[id]` | Edit fields (including `sprintId` and `storyPoints`) or delete |
| POST | `/api/tasks/[id]/status` | Move a task to a new status; records a status event |
| POST | `/api/tasks/[id]/comments` | Add a comment (mentions notify users) |
| POST | `/api/tasks/[id]/timelog` | Log time |
| POST | `/api/tasks/[id]/attachments` | Upload an attachment |
| POST, DELETE | `/api/tasks/[id]/presence` | Heartbeat and release the "I have this open" marker |
| POST | `/api/tasks/[id]/summarize` | AI ticket summary |
| POST | `/api/tasks/[id]/triage` | AI triage and risk suggestion |

## Chat and notifications

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/projects/[slug]/messages` | Project team chat history and send |
| POST | `/api/projects/[slug]/messages/upload` | Chat attachment upload |
| GET | `/api/projects/[slug]/socket-token` | Short-lived token for the Socket.IO connection |
| GET | `/api/notifications` | Current user's notifications |
| POST | `/api/notifications/read-all` | Mark all read |

## Clients (staff side)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/projects/[slug]/clients` | Clients of the project |
| GET, POST | `/api/projects/[slug]/clients/[clientUserId]/messages` | Private thread with a client |
| POST | `/api/projects/[slug]/clients/[clientUserId]/messages/upload` | Thread attachment |
| GET | `/api/projects/[slug]/clients/[clientUserId]/tasks` | Concerns raised by that client |

## Business portal (client side)

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/business/concerns` | List and raise concerns (become `CLIENT_CONCERN` tasks) |
| PATCH | `/api/business/concerns/[id]` | Edit own concern |
| GET, POST | `/api/business/messages` | The client's thread with staff |
| POST | `/api/business/messages/upload` | Attachment upload |

## Reports and AI

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/reports/analytics-export` | Excel analytics export |
| GET | `/api/reports/client-bugs` | Client-reported bugs for a date |
| POST | `/api/ai/generate-report` | Turn steps to reproduce into a structured bug report |
| POST | `/api/ai/monthly-summary` | AI summary for a month: `{ month: "YYYY-MM" }` (AD) or `{ calendar: "BS", bsYear, bsMonth }` (Bikram Sambat month) |
| POST | `/api/ai/qa-insight` | AI comparison of this and last month's QA performance |

## Files

`GET /api/uploads/[...path]` serves uploaded files after checking the caller's access (staff, or the client who owns the concern or thread).
