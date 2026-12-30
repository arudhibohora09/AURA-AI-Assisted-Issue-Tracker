# Features

aura joins four jobs in one system: **QA** reports bugs, **developers** deliver work (linked to GitHub), **the team** plans sprints and talks in one place, and **business development (BD)** looks after clients and passes their issues to the developers. This file describes each area and how to use it. Areas 0 to 3 and 5 to 6 are the core of the staff app; areas 7 to 14 are the newer team, client and file features.

## Contents

0. [Public home page](#0-public-home-page)
1. [Accounts and roles](#1-accounts-and-roles)
2. [Projects and teams](#2-projects-and-teams)
3. [Work items and the board](#3-work-items-and-the-board)
4. [QA: steps to reproduce become a bug report](#4-qa-steps-to-reproduce-become-a-bug-report)
5. [Sprint planning](#5-sprint-planning)
6. [Developers and GitHub](#6-developers-and-github)
7. [Team communication](#7-team-communication)
8. [Files and project documents](#8-files-and-project-documents)
9. [Business development and clients](#9-business-development-and-clients)
10. [Client portal](#10-client-portal)
11. [Leads, plans and invoices](#11-leads-plans-and-invoices)
12. [Time log, dashboard and reports](#12-time-log-dashboard-and-reports)
13. [Calendar: AD and BS](#13-calendar-ad-and-bs)
14. [AI helpers](#14-ai-helpers)
15. [Excel import and export reference](#15-excel-import-and-export-reference)

---

## 0. Public home page

`/` is a marketing page for aura with the main features, a link to the staff sign-in and one to the client portal. Signed-in staff see an "Open app" button. Set `CONTACT_EMAIL` in `src/lib/theme.ts` so "Book a demo" and "Contact us" reach you. `/about` and `/contact` are public too.

## 1. Accounts and roles

| Role | Where they work | Access |
|---|---|---|
| `ADMIN` | Staff app and Business area | Everything, including users, the client directory and billing |
| `PROJECT_MANAGER` | Staff app | Manages sprints, project teams and project documents |
| `DEVELOPER`, `QA` | Staff app | Projects they are members of |
| `BUSINESS_MANAGER` | Business area (`/business/team`) | Sees every lead, client and project of the BD team; assigns projects and clients; runs the team |
| `SALES` (BD member) | Business area | Sees only the projects assigned to them, their own leads and their own clients |
| `CLIENT` | Client portal (`/business`) | Their own project, concerns, conversation and invoices only |

- Staff sign in at `/login`, BD and clients at `/business/login`.
- Admins manage staff at `/admin/users`. The business manager manages BD members at `/business/team/members`. Client companies are in the Directory (`/business/team/directory`, admin only).
- Every page and every API route checks the role on the server. A record you may not see answers "not found".
- **Sign-up** (`/signup`) creates a Developer account with a username and a password of at least 4 characters; an admin can change the role afterwards.
- **User admin** (`/admin/users`, admin only): search, add, edit the role, activate or deactivate, reset a password, delete. You cannot deactivate your own account.
- **Client accounts** are created from a lead, from "New client portal", or by an admin in the Directory. "Resend credentials" issues a new temporary password, shown once.
- A built-in `admin` / `admin` login exists on first use (see the caveats in the README).

![User admin](screenshots/admin-users.png)

### Settings

`/settings` (staff) has four tabs.

| Tab | Who can change it | What it holds |
|---|---|---|
| Reminders | Admin only (others see the values) | Lead time for ticket due dates and project meetings (1, 2, 3, 5 or 7 days); which hand-offs send reminders (developer submission, QA handover, sprint deadline, ticket due dates); in-app notifications on or off; e-mail on or off (needs SMTP and the person's e-mail on their profile) |
| Calendar | Admin only | Default calendar for everyone (AD or BS) and the first day of the week (Sunday or Monday). Anyone can still switch AD / BS from the top bar |
| Profile | Each person | Full name, username, e-mail, profile photo, post (job title), company name, phone and address, and working days |
| Password | Each person | Current password, new password and a strength bar; at least 8 characters with a number and a symbol |

A bar at the bottom shows "You have unsaved changes" with **Discard** and **Save changes**.

![Settings, Reminders tab](screenshots/settings-reminders.png)

## 2. Projects and teams

- Projects list at `/projects`; create at `/projects/new` with the client name, dates, the **stages** the project uses (a short To Do to Done flow is possible for a meetings project), optional client **meetings** (members are reminded) and a **ticket key** prefix such as `AURA`.
- Each project has a roster at `/projects/<slug>/team` with Lead, QA and Developer roles. Once a roster exists, only members can use the project chat, tasks and files.
- Project settings at `/projects/<slug>/edit`. The project page has buttons for Sprints, Bugs, Development, Client (issues from BD), **Files**, Team and Export to Excel.
- Every person has a profile page (`/users/<id>`) with their photo, the projects they are on and their open tasks. A person or an admin can change the photo there.

![Projects](screenshots/projects-list.png)

![Project team](screenshots/project-team.png)

## 3. Work items and the board

Project board at `/projects/<slug>`: a kanban with Backlog, Task Breakdown, Todo, In Progress, Testing in Development, Ready for Staging, Ready for Testing, QA Testing, Verification, Completed and a Reverted lane. A project only shows the stages it chose.

A work item has: key (`AURA-42`), title, rich-text description, type, priority flag, deadline, assignees, severity (bugs), deploy target, story points, sprint, attachments, comments, time log, subtasks, AI summary and a full status history (`/projects/<slug>/tasks/<id>/history`).

**Types:** Story, Feature, Improvement, Epic, Change Request, Bug Fix, Issue, Misc and Client Concern. Bug types (Bug Fix, Issue, Client Concern) show Severity and **Steps to reproduce**.

Other behaviour:
- **Presence:** opening a ticket tells others "someone has this open" (45 s). It is a courtesy signal, not a lock.
- **Mentions** (`@Name`) in comments and chat notify the person; the **bell** shows assignments, mentions, status changes, comments and reminders.
- **Attachments:** images, files, voice, audio and video, with captions.
- **Deleting:** admins can delete any ticket; everyone else only tickets they created.
- **Bugs list** at `/projects/<slug>/bugs` shows Bug Fix, Issue and Client Concern items with Open, Resolved and All filters.
- **Sub tasks:** a ticket can have sub tasks, each a work item of its own with its own assignees and time log.

![Project board](screenshots/project-board.png)

![Bugs list](screenshots/bugs-list.png)

### Web and mobile: one ticket on linked projects

Keep the web app and the mobile app as two projects, then link them (admin: **Edit project → Linked projects**).

- **Raise once:** on the new-ticket form tick the other project under **Also add this ticket to**, or open an existing ticket and press **+ Add to …**.
- **Separate progress:** each project has its own status, sprint, assignees and ticket key. Assignees carry over only if they are members of the other project.
- **Shared content:** title, description, type, priority, severity, deadline, comments and files.
- The board card shows where the other side is (for example `⇄ Mobile: In Progress`), and the ticket shows **Done in all projects** once every copy is completed.
- Deleting a copy removes only that project's ticket, with the comments and files added there.

## 4. QA: steps to reproduce become a bug report

QA does not have to format a report by hand.

1. Open **New item** on a project and choose a bug type (Bug Fix, Issue or Client Concern).
2. Type the **steps to reproduce** in your own words, one step per line is enough.
3. While you type, aura checks the project's last 300 bug tickets and warns "This looks like ticket #123" with the reason, so duplicates are caught before they are filed. It never blocks you.
4. Press **Generate**. aura writes a clear title, a structured report (summary, numbered steps, actual result, expected result) and suggests a severity and a priority. It uses only the facts in your notes and leaves a bracketed placeholder instead of guessing.
5. Edit anything, attach screenshots or a video, assign it and **Create**. The ticket gets its key and a priority flag, and the assignee is notified.
6. The raw steps are kept with the ticket (`rawDescription`) beside the generated report.

![New ticket: steps to reproduce and Generate](screenshots/new-bug-ticket.png)

**Screenshots.** QA can also give aura a screenshot instead of, or together with, the steps.
- Press **+ Screenshot** next to Generate, or paste a screenshot straight into the steps box. Up to three PNG, JPEG or WebP images; they are shrunk in the browser before they are sent.
- Press **Generate**. A model that can see images reads the screenshots with the notes. You can also give only a screenshot, or only a short explanation, and still press Generate.
- aura looks for **duplicate entries** (the same row or item shown more than once), **layout problems** (overlapping or cut-off text, misalignment), **UX problems** (confusing labels, no feedback, empty states) and **visible errors**, and quotes on-screen text exactly. It names only what it can see and never invents text.
- The report gets an extra **Screenshot Findings** section, and a box under Generate shows what the AI saw, the kind of problem (duplicate entries, UI / UX, something not working) and a reminder to check it. If the steps box was empty, it is filled with one sentence about what the screenshot shows, so the ticket keeps its source.
- Reading screenshots needs a vision model. With Ollama run `ollama pull llama3.2-vision` once (about 8 GB, runs locally so screenshots never leave the machine); with OpenAI, `gpt-4o-mini` reads images already. Set `OLLAMA_VISION_MODEL` or `OPENAI_VISION_MODEL` to use another. If the model is missing, the form says which command to run and the report can still be generated from the steps alone.
- It is slower than text only (up to a minute on a laptop). The screenshots are still attached to the ticket as proof when it is created.

From there QA tests the fix in QA Testing, accepts it (Verification) or sends it back with a note; reports count it as a success or failure automatically. Requires an AI provider (OpenAI or local Ollama); without one the form still works and the report is typed by hand. See [section 14](#14-ai-helpers).

On the new-ticket form, bug types also have **Environment**, **Browser** and **Device** dropdowns. The choice fills the report's Environment section, before or after **Generate**.

## 5. Sprint planning

Sprints plan any kind of work, not only bugs. Open the global `/sprints` page or a project's `/projects/<slug>/sprints`.

**Lifecycle:** Planned, then Active, then Completed.
- Only a lead, project manager or admin can create, edit, delete, start or complete.
- A project can have one active sprint at a time.
- Completing a sprint asks where unfinished items go: back to the backlog or into another open sprint.
- A sprint can have its own stages, and an "end stage" that counts as done.

**Hand-off deadlines and reminders.** A sprint moves work along a chain: developers submit to QA, QA hands over to the department, then the sprint ends on the final release date. The create form asks for all three dates and checks they are in order and inside the sprint. The final release date stays fixed once the sprint starts.
- Everyone concerned is alerted **5 days** before each date, **3 days** before it, and on the day itself. This is fixed for every sprint.
- Developers are reminded about developer submission and the sprint deadline, QA about QA handover and the sprint deadline, leads about all three. People who only have tickets in the sprint count as developers; whoever created the sprint counts as a lead.
- An admin decides on **Settings > Reminders** which of the three hand-offs send reminders, whether ticket due dates and project meetings are reminded (1, 2, 3, 5 or 7 days before), and whether reminders go to the bell, to e-mail, or both.
- There is no background scheduler: reminders are created when the notification bell next checks (at most once every five minutes per person) and each one is created only once. E-mail is sent only when SMTP is set up and the person has an e-mail on their profile.

**GitHub while planning.** The new-sprint form (on `/sprints` and on a project's own sprint page) has a **GitHub for this sprint** box. It shows the selected project's ticket key (for example `ANCH`, so tickets read `ANCH-1`, `ANCH-2`) and its linked repository. If either is missing, a lead, project manager or admin can set the key and link the repository (`owner/name`) right there; everyone else is told to ask the project lead. The box then points to the Development page for the last step, adding the webhook in GitHub. Every ticket already has its own unique number, so its key is unique across the whole system.

![New sprint form with the GitHub box](screenshots/sprint-new-form.png)

![Sprint Plan: every sprint across all projects](screenshots/sprint-plan-list.png)

**Sprint page** (`/projects/<slug>/sprints/<id>`): dates, goal, status and deadline badge; progress by items and story points; a **burndown chart** built from completion dates; the work items list; a **backlog panel** with checkboxes and "Add N to sprint"; and **Excel import** to bulk-create items. The sprint list shows the average **velocity** of the last three completed sprints.

## 6. Developers and GitHub

Developers link their work to tickets through GitHub, so the board follows the code instead of someone dragging cards.

**Connect a project** at `/projects/<slug>/development` (lead, project manager or admin):
1. Choose the **ticket key** prefix (for example `AURA`).
2. Enter the repository (`owner/repo`). aura shows a webhook address and a secret with copy buttons.
3. In GitHub, add a webhook to `https://<your-host>/api/webhooks/github`, content type JSON, using that secret, for push, pull request, branch/tag create, and deployment status events. The page flips to **Connected** by itself when the first event arrives.
4. Map your deployment **environments** (development, testing, staging, production) if their names differ; "prod" is understood as production.

![Development page](screenshots/development.png)

**The key is the only link.** A branch name, commit message or PR title that contains `AURA-42` attaches that activity to the ticket. Nothing is guessed.

| GitHub event | Ticket moves to |
|---|---|
| Branch created or pushed | In Progress |
| Pull request opened | Testing in Development |
| PR merged into the dev branch | Ready for Staging (when no other PR of the ticket is still open) |
| Staging deployment succeeds | Ready for Testing |
| Production deployment succeeds | Completed |

Automation only moves a ticket **forward** and only uses stages the project (and sprint) really has. Projects without deployment events get the same last two moves when commits reach the staging or production branch. Moves are recorded in the ticket history as made by "GitHub".

**Versions and releases (X.Y.Z.A).** When a production release is identified (a Production deployment succeeds, or commits reach the production branch), aura gives the project its next version from the tickets that release completed.

| Number | Raised by | Example |
|---|---|---|
| X, major | A ticket a lead marked **Architectural change** | Moving to a new payment service |
| Y, minor | Feature, Story, Epic, Improvement, Change Request | Export to Excel |
| Z, bug fix | Bug Fix, Issue, Client Concern | Login button does nothing |
| A, patch | Miscellaneous | Rename a button label |

- The highest level among the release's tickets wins, and every number after it goes back to 0 (1.1.0.1 plus a bug fix is 1.1.1.0; plus an architectural change is 2.0.0.0).
- The first release gets the project's start version, **1.0.0.0** unless a lead changes it on the Development page before then.
- A release holds the completed tickets that have not shipped before. A failed deployment, a repeated delivery, or a deployment that completes nothing makes no release.
- The creator, assignees and project leads are notified. Each shipped ticket shows **Released in X.Y.Z.A**, and the board shows the latest version next to the project name.
- **Architectural change** is a checkbox on the new-ticket and edit forms. Only a lead, project manager or admin can set it, and it cannot change once the ticket has shipped.

![Versions and releases on the Development page](screenshots/release-versions.png)

![A shipped ticket: Released in 2.0.0.0 and Architectural change](screenshots/release-ticket.png)

![The Architectural change checkbox on the ticket edit form](screenshots/release-flag.png)

**On the ticket:** a **Development** tab lists the branch, commits, pull request and release that GitHub reported. **Smart commits** (can be switched off per project) read `#comment ...`, `#time 1h 30m` and `#done` from a commit message and add a comment, log time or complete the ticket. Signatures are checked with the project's secret and repeated deliveries are ignored.

## 7. Team communication

The team talks inside the project, next to the work.

| Conversation | Who is in it | Where |
|---|---|---|
| **Project chat** | The project's developers, QA and product/project managers | `/projects/<slug>/chat`, plus a chat head that follows you around the project pages |
| **Ticket discussion** | Anyone on the ticket | The ticket's Discussion tab; comments can mention people |
| **Developer chat** (BD and developers) | The project's developers and the BD people on that project | The BD chat panel on the business pages and `/projects/<slug>/client-issues` |
| **Client conversation** | One client and the BD team that serves them | The client desk; developers never see it |

Every chat box is the same component and supports:
- **@mentions** of teammates, chosen from a list with the keyboard; the person gets a notification.
- **Photos and videos** that show and play inside the chat, **any file** (PDF, documents, spreadsheets, archives) as a card with Open and Download, and several files at once. Files can be dragged onto the box or pasted.
- **Voice notes** recorded in the browser, with a timer, played in the chat.
- **Paste with Ctrl+V.** Take a screenshot with the snipping tool (or copy any image or file) and press Ctrl+V. In a chat box the pasted file shows a **preview** with a remove button; type a caption if you like and press Enter or Send. It works with the box focused, and also when nothing is focused on the page. Pasting never sends by accident, and ordinary text pastes as usual. See [Paste everywhere](#paste-everywhere-ctrlv) below.
- **Links**: any `http` or `https` address is clickable and gets a small preview card.
- Live delivery over Socket.IO with a polling fallback.
- Up to 100 MB per file.

![Project chat](screenshots/project-chat.png)

Private person-to-person direct messages exist in the code but are switched off.

### Paste everywhere (Ctrl+V)

A screenshot from the snipping tool, an image copied from a page, or a file copied in Explorer can be pasted with Ctrl+V in all of these places.

| Where | What Ctrl+V does |
|---|---|
| Project chat, developer chat, client conversation (staff and client portal) | Shows a preview in the message box; Enter or Send sends it, with your typed text as the caption |
| New ticket form | Attaches it as proof; for bugs the AI reads it when you press Generate. Works from any field, including the title and description |
| A ticket (any tab, the comment box, the edit form) | Attaches it to the ticket and says so; find it in the File tab |
| A project's Files page | Files it as a project document in the selected folder |
| Client portal, raise a concern | Attaches it to the concern (from the description box, or from anywhere on the page) |
| Profile photo and company logo | Click the box, then paste a picture to use as the photo |

Pasted screenshots are named `screenshot-<date>-<time>.png`. When a page has more than one place that could take a paste (a form and a chat box), it goes to the one you used last; a closed chat panel never takes it. Plain text pastes normally everywhere.

## 8. Files and project documents

Everything shared in a project can be found again in one place: **Files** on the project page (`/projects/<slug>/files`; BD use `/business/team/projects/<slug>/files`). "My files" in the sidebar (`/files`) lists what you sent in project chats.

**What the Files page collects**

| Source | Visible to |
|---|---|
| Project documents (the library below) | Project members and the BD people on the project |
| Project chat | Project members |
| Tasks (ticket attachments) | Project members |
| Developer chat | People who can open that chat |
| Client conversation and client concerns | Only the BD team that serves that client |

Privacy rules are applied to every file, so developers never see files from a client conversation, and the download link is checked again when the file is opened.

**Project documents (the library).** Anyone who can open the project's files can file PDFs, specs, contracts, reports and other documents with **+ Add documents**: choose several files or drag them in, pick a folder (General, Requirements, Design, Contracts, Reports, Meeting notes, Other) and add an optional note. Documents are kept on the server under `uploads/<project>/docs/`. PDFs and text files have an **Open** link; every file has **Download**. The person who filed a document, a project manager or an admin can remove it.

![Project Files page](screenshots/project-files.png)

![My files](screenshots/my-files.png)

**Finding things later:** filter by type (Documents, Photos & videos, Voice notes) and by source (Project chat, Tasks, Developer chat and so on), and search by file name, person, folder, note or chat.

## 9. Business development and clients

The BD team has its own area at `/business/team` (header: Projects, Leads, Clients, Billing, Directory for admins, Team for managers).

**Clients list** (`/business/team/clients`): one row per client portal with owner, project and plan. A **Message** button opens the conversation; **Desk →** opens the client desk. A "Needs reply" tag shows who is waiting.

**Client desk** (`/business/team/clients/<id>`): every concern the client raised, in three tabs, **Needs triage**, **With developers** and **Closed**. For each new concern the BD person can:
- **Forward to developers.** Write your own title and brief, set the priority and choose which of the client's files to share. aura creates a developer ticket in the project's backlog and copies the chosen files onto it. The developers see your brief and files, **not** the client's name, messages or contact details. The concern becomes "With developers".
- **Ask the client** a question in the conversation before deciding.
- **Resolve myself** with a note to the client, or **Decline** with a reason the client will read.
- **Reopen** a resolved or declined concern.

**Raise an issue yourself.** **+ New issue for developers** on the client desk lets BD write a new issue (title, brief, priority) that goes straight to the project's backlog without waiting for a client concern. It is notified to the project's members, leads and managers.

**Follow-through.** A forwarded concern shows its developer ticket key and status. When developers move the ticket, the status flows back to BD and, in simple words (Raised, With developers, Fixed), to the client. From the card BD can open the developer conversation, update the client, and log their own time on the ticket.

![Clients list](screenshots/bd-clients.png)

![Client desk](screenshots/client-desk.png)

**Messages** (`/business/team/clients/<id>/messages`): a full-page chat with two tabs, **Client** (private to BD and the client) and **Developers** (the project's developer chat). An orange mark means the client is waiting for a reply.

![Client conversation](screenshots/client-conversation.png)

**Developers' side.** Forwarded and BD-raised tickets appear on the project board like any other and on `/projects/<slug>/client-issues`, which shows each one with three simple states (Not fixed, In process, Fixed) instead of the full pipeline. Developers answer BD in the developer chat.

![Client issues, developer side](screenshots/developer-client-issues.png)

**BD team area.** Besides the desk, `/business/team` has Projects (with the website form key, assigned members and the project's clients), Leads, Clients, Billing, the Directory of client companies (admin) and Team (manager).

![Leads inbox](screenshots/bd-leads.png)

![Business directory](screenshots/bd-directory.png)

![BD team members](screenshots/bd-members.png)

## 10. Client portal

Clients sign in at `/business/login` and see only their own project:
- **Raise a concern** with a subject, description, priority and attachments; see it move from Raised to With our team to Fixed.
- **Conversation** with the BD team: text, photos, videos, files, voice notes and links.
- **Billing**: their plan, invoices (printable) and payment status.
- **Profile** with company logo and details.

A client never sees developers, other clients or internal tickets.

## 11. Leads, plans and invoices

- **Leads:** each client website posts its contact form to a public endpoint keyed to the project. The message becomes a lead in the BD inbox (`/business/team/leads`) with an owner and a status: New, Contacted, Qualified, Won, Lost. The form is guarded by a project key, optional allowed websites, a hidden trap field and a limit of five messages per hour per visitor. Members reply from the lead page.
- **Create client portal:** one button on a lead (or "New client portal" on the clients page) creates the client login, links the project and generates a temporary password, optionally e-mailed.
- **Plans and subscriptions:** the manager defines plans (monthly or yearly), starts a subscription for a client and can upgrade, downgrade, change or cancel it. Every change is kept as an event.
- **Invoices:** create, send, mark paid or void; automatic invoice numbers; printable view; the client sees the ones sent to them. Money is stored in whole minor units.
- **Access:** managers see everything; members see their assigned projects, their own leads and their own clients.

## 12. Time log, dashboard and reports

- **Time log:** each person logs minutes on tickets; a day holds at most 480 minutes and only today can be logged. Past days are a read-only history (Complete, Under or Over 480). `/timelog` filters by person, project and date, with Excel export. Everyone sees their own; the admin sees all.
- **Dashboard** (`/dashboard`): personal and team overview, monthly comparisons, client-reported bugs by date, AI monthly summary and QA insight.
- **Project Report** (`/reports`): live analytics with a date filter and four one-click Excel downloads: monthly, quarterly, yearly and KPI (success, failure, trends, people, projects, sprints, development activity and every ticket).
- **Project export:** Excel of all tickets from the board, with a date range.

![Dashboard](screenshots/dashboard.png)

![Project Report](screenshots/project-report.png)

![Time Log](screenshots/time-log.png)

## 13. Calendar: AD and BS

An AD | BS switch in the top bar changes how dates are shown and entered; the choice is saved in the browser. BS pickers are Year, Month (Baisakh to Chaitra) and Day dropdowns. Dates are always stored as AD.
- Applied to sprints, ticket deadlines, exports, reports, client concern dates and the dashboard's date pickers and monthly summary.
- Not applied: timestamps with a time of day (chat, history, comments), the burndown axis, and the text of reminder notifications.
- BS conversion only works for the years in the converter's table.

## 14. AI helpers

Require `OPENAI_API_KEY` or a local Ollama server (`AI_PROVIDER=ollama`). AI is always a helper; a person reviews the result.
- **Bug report writer:** steps to reproduce become a structured report with severity and priority ([section 4](#4-qa-steps-to-reproduce-become-a-bug-report)).
- **Duplicate finder:** a keyword pass picks the 40 closest tickets and the model decides which are true duplicates. Without an AI provider it falls back to keyword matches. It is not applied to subtasks or client-portal concerns.
- **Triage:** suggests a risk level and why.
- **Ticket summary:** a short summary of a long ticket.
- **Monthly summary and QA insight:** the numbers are calculated first and the model only explains them.

## 15. Excel import and export reference

| Where | Direction | Notes |
|---|---|---|
| Sprint page | Import | `.xlsx`, 10 MB max, columns listed in [API.md](API.md) |
| Sprint page | Template download | Includes a Reference sheet with valid types, priorities, severities and team members |
| Project board | Export | All tickets, optional date range |
| Project Report | Export | Monthly, quarterly, yearly and KPI workbooks |
| Time log | Export | Minutes per ticket and person |
