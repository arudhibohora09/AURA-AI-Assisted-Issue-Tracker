# Features

## 0. Public home page

`/` is a marketing page for aura with the product's main features, a link to the staff sign-in and one to the client portal. Signed-in staff see an "Open app" button. Set `CONTACT_EMAIL` in `src/lib/theme.ts` so "Book a demo" and "Contact us" reach you.

## 1. Accounts and roles

| Role | Access |
|---|---|
| `ADMIN` | Everything, including user admin, the business directory and the client portal |
| `PROJECT_MANAGER` | Staff app; can manage sprints and project teams |
| `DEVELOPER`, `QA` | Staff app |
| `SALES` (Sales / BD) | Staff app. Same access as Developer and QA for now; no sales-specific permissions yet |
| `CLIENT` | `/business` portal only |

Admins manage staff at `/admin/users` and business accounts at `/admin/business` (create, edit, reset password, resend credentials).

## 2. Projects and teams

- Projects list at `/projects`; create at `/projects/new`.
- Each project has a roster at `/projects/<slug>/team` with Lead, QA and Developer roles. Once a roster exists, only members can use the project chat.

## 3. Work items and the board

Project board at `/projects/<slug>`: a kanban with these columns: Backlog, Task Breakdown, Todo, In Progress, Testing in Development, Ready for Staging, Ready for Testing, QA Testing, Verification, Completed, plus Reverted as an exception lane. Search within the project is in the top bar.

A work item has: title, rich-text description, type, priority, deadline, assignees (multi-select), severity (bugs), deploy target (Staging or Production), story points, sprint, attachments, comments, time log, subtasks, AI summary and a full status history (`/projects/<slug>/tasks/<id>/history`).

**Types:** Story, Feature, Improvement, Epic, Change Request, Bug Fix, Issue, Misc, Client Concern. Bug types (Bug Fix, Issue, Client Concern) show Severity and the "Steps to reproduce" plus AI report generator; other types show a plain Description and Story points.

Other behaviour:
- **Presence:** opening a ticket tells others "someone has this open" (45 s expiry) to avoid two people working the same ticket. It is a courtesy signal, not a lock.
- **Mentions** (`@Name`) in comments and chat notify the person.
- **Notifications** appear in the bell in the top bar for assignments, mentions, status changes and comments.
- **Attachments:** images, files, voice, audio and video, with captions.

## 4. Sprint planning

Sprints are for planning any kind of work, not only bugs. Open the global `/sprints` page or a project's `/projects/<slug>/sprints`.

**Lifecycle:** Planned, then Active, then Completed.
- Only a lead, project manager or admin can create, edit, delete, start or complete.
- A project can have one active sprint at a time.
- Completing a sprint asks where unfinished items go: back to the backlog or into another open sprint.

**Hand-off deadlines and reminders.** A sprint moves work along a chain: developers submit to QA, QA hands over to the department, then the sprint ends. The create form asks for all three dates (developer submission, QA handover, sprint deadline) and checks they are in order and inside the sprint. The sprint page shows them as three chips with days left.
- Each person chooses how early to be reminded on the **Settings** page in the sidebar: 1, 2, 3, 5 or 7 days before (default 1). They get a bell notification that many days before each deadline that concerns their role, and again on the day itself.
- Developers are reminded about the developer submission and sprint deadlines, QA about QA handover and sprint deadline, project leads (and the sprint's creator) about all three. People only assigned to a sprint's tickets are treated as developers.
- There is no background scheduler, so reminders are created when the notification bell next checks (it polls regularly, and generation is limited to once every five minutes per user). A reminder is created once; changing a deadline date creates a fresh one. Reminders are in-app only, not email.
- Sprints created before this feature have no developer or QA dates and only get the sprint-deadline reminder; edit the sprint to add them.

**Sprint page** (`/projects/<slug>/sprints/<id>`):
- Header with dates, goal, status badge and a deadline badge while active.
- Progress bar with items done and story points done out of total.
- **Burndown chart** for Active and Completed sprints: remaining points (or items when nothing has points) against a dashed ideal line. It is built from the date each item was completed. Work added mid-sprint counts as if it had been there from day one.
- **Work items list** with type tag, points, status, priority and assignees; items can be removed from an open sprint.
- **Backlog panel:** unsprinted, unfinished items with checkboxes and an "Add N to sprint" button.
- **Excel import:** download the template, fill it in and import to bulk-create items inside the sprint. Rows with problems are skipped and reported; unknown assignees produce warnings.

**Sprint list** shows each sprint's status, progress, points, and the average velocity of the last three completed sprints.

**Duplicate detection:** while someone types a bug (Bug Fix, Issue or Client Concern) on the new-item form, the app checks the project's last 300 bug tickets and shows "This looks like ticket #123" with a link, status, confidence and reason before they submit. A keyword pass picks the 40 closest tickets and the AI model decides which are true duplicates. Without an AI provider it falls back to keyword matches only. It never blocks submitting, and each suggestion can be dismissed with "Not a duplicate". Not applied to subtasks or to client-portal concerns.

## 5. Bugs list

`/projects/<slug>/bugs` lists Bug Fix, Issue and Client Concern items for the project, with Open, Resolved and All filters. Bugs are tracked here independently of sprint planning; a bug that happens to sit in a sprint still appears.

## 6. Calendar: AD and BS

An AD | BS switch in the top bar changes how dates are shown and entered. The preference is saved in the browser.
- BS date pickers are Year, Month (Baisakh to Chaitra) and Day dropdowns with correct month lengths.
- Dates are always stored as AD; only the display and input change.
- Applied to: sprint create and edit, ticket deadlines, the project export range, report date range, sprint dates, ticket deadlines and created dates, client concern dates.
- Dashboard: the Client Reported Bugs date picker and its "no bugs on ..." text follow the switch, and the Monthly summary uses BS months (Baisakh to Chaitra) and BS years. In BS mode the summary covers the chosen BS month (its 1st to the 1st of the next, 29-32 days) and is labelled, for example, "Aswin 2083 BS".
- Not applied: timestamps with a time of day (chat, history, comments), the dashboard QA pulse and trend-chart labels (their numbers are calendar-month based), the burndown axis, and the text of reminder notifications (generated on the server, which does not know your browser setting).
- BS conversion only works for the years in the converter's table.

## 7. Team chat

`/projects/<slug>/chat` is a real-time group chat per project over Socket.IO, with attachments, voice and mentions. A chat head follows you around the project pages. Falls back to polling if the socket server is unavailable.

## 8. Client portal and business directory

- Admin creates business accounts in the Business Directory.
- Clients sign in at `/business/login`, see their project, raise **concerns** (these become `Client Concern` tickets visible to staff) and chat privately with the staff in a 1:1 thread with attachments.
- Staff open `/projects/<slug>/clients` to see client threads and the concerns each client raised.

## 9. Dashboard and reports

- `/dashboard`: personal and team overview, monthly comparisons, client-reported bugs by date, with AI monthly summary and QA insight.
- `/reports`: project analytics with a date filter and Excel export (resolution times, QA performance, bug counts).
- Project export: Excel of all tickets from the project board, with a date range.

## 10. AI helpers

Require `OPENAI_API_KEY` or a local Ollama server (`AI_PROVIDER=ollama`).
- Generate a structured bug report from steps to reproduce.
- Summarise a ticket.
- Triage a ticket and suggest a risk level.
- Monthly summary and QA performance insight.

## 11. Excel import and export reference

| Where | Direction | Notes |
|---|---|---|
| Sprint page | Import | `.xlsx`, 10 MB max, columns listed in [API.md](API.md) |
| Sprint page | Template download | Includes a Reference sheet with valid types, priorities, severities and team members |
| Project board | Export | All tickets, optional date range |
| Reports | Export | Analytics workbook |
