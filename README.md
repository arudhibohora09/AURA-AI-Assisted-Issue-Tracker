# aura (Tech-crm-ai)

aura is a project-management, QA and client-management system for a software company. QA turns steps to reproduce into a bug report, developers link work to GitHub, the team plans sprints and talks in one place, and the business development (BD) team looks after clients and passes their issues to the developers. Every file shared in a project, and every document filed with it, can be found again on the project's Files page.

This is the main document. Detail lives in `docs/`:

| Document | What it covers |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Install, environment variables, database, running locally |
| [docs/FEATURES.md](docs/FEATURES.md) | Every feature, module by module, and how to use it |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Tech stack, folder layout, auth, real-time chat, AI, conventions |
| [docs/DATABASE.md](docs/DATABASE.md) | Data model, enums, relations, migration history |
| [docs/API.md](docs/API.md) | Every HTTP endpoint, method and purpose |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | What was built, in order, newest first |
| [docs/aura-who-does-what.docx](docs/aura-who-does-what.docx) | A simple role-by-role guide (BD, developer, QA, lead, admin, client) with the user flows, in short points |
| [docs/screenshots/](docs/screenshots/) | Screenshots of the running system, used in FEATURES.md and the proposal |
| [docs/aura-project-proposal-final.docx](docs/aura-project-proposal-final.docx) | The project proposal for submission (Word, plain format). The earlier edition `aura-project-proposal-updated.docx` is kept |

## At a glance

- **Stack:** Next.js 16 (Pages Router, Turbopack), React 19, TypeScript, Prisma 7 on PostgreSQL, Socket.IO, ExcelJS, OpenAI (or local Ollama), GitHub webhooks.
- **Three audiences:** staff (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA`) use the main app; the BD team (`BUSINESS_MANAGER`, `SALES`, and admins) use `/business/team`; `CLIENT` accounts use `/business`.
- **Core objects:** a Project holds work items (tasks), sprints, a GitHub link, conversations, documents, leads and clients. Work items move through a stage pipeline each project can shorten.
- **Dev servers:** the web app on port 3000 and a Socket.IO server on port 4001, both started by `npm run dev`.

## Quick start

```bash
npm install
# create .env (see docs/SETUP.md)
npx prisma migrate dev
npx prisma db seed        # optional demo data
npm run dev               # http://localhost:3000
```

## Feature summary

- **QA bug reports:** write the steps to reproduce, describe the problem, or attach / paste a screenshot, press Generate and a structured report with severity and priority is produced (a vision model reads screenshots and spots duplicate entries and UI problems); duplicate tickets are flagged while typing.
- **Sprint planning:** Planned, Active, Completed; backlog panel; hand-off deadlines with reminders; velocity; burndown; Excel import; ticket key and GitHub repository can be set from the new-sprint form.
- **Developers and GitHub:** ticket keys (`AURA-42`) in branches, commits and PR titles move tickets by themselves; a Development tab shows branch, commits, PR and release; smart commits.
- **Team communication:** project chat, ticket discussion and a developer-to-BD chat, all with @mentions, photos, videos, any file, voice notes and links.
- **Paste with Ctrl+V:** paste a screenshot from the snipping tool into any chat (with a preview), the new-ticket form, a ticket, the Files page, the client portal concern form and the profile photo box.
- **Files:** a Files page per project that gathers every shared file plus a document library for PDFs, specs and contracts; "My files" for each person.
- **Release versions:** when a production release is identified, the project automatically gets its next version `X.Y.Z.A` (major, minor, bug fix, patch) from the tickets the release completed, with an *Architectural change* flag for major releases and a release history on the Development page.
- **Business development:** leads from client websites, one-step client portals, a client desk where BD forwards a client's concern to developers (with their own brief), resolves it or declines it, or raises a new issue for developers directly.
- **Client portal:** clients raise concerns, follow them from Raised to Fixed, chat with BD, and see plans and invoices.
- **Billing:** plans, subscriptions with history, and invoices.
- **Time and reports:** a 480-minute daily time log, dashboard, and monthly, quarterly, yearly and KPI Excel reports.
- **AI helpers:** bug-report writer, duplicate finder, triage and risk, ticket summary, monthly summary, QA insight.
- **Calendar:** global AD / BS (Bikram Sambat, Nepali) switch for dates.
- **Settings:** admin-wide reminder rules and default calendar; personal profile, photo, working days and password.
- **Accounts:** staff sign-up, user admin, client accounts with temporary passwords, and a client Directory.

## Known caveats

- A built-in `admin` / `admin` login is bootstrapped on first use. Change or remove it before any shared or production deployment.
- Each project chooses its own stages from the full pipeline (Backlog to Completed, plus Reverted); the bug-fix stages (QA Testing, Verification) apply to every work item type that project uses.
- The Next.js version in this repo has breaking changes from older versions. Read the guides in `node_modules/next/dist/docs/` before changing framework-level code (see `AGENTS.md`).
- `taskPresence.upsert` can throw a unique-constraint error when two heartbeats race; it is logged but does not break the page.
- Uploaded files (chat attachments and project documents) are stored on local disk under `uploads/`, which is not suitable for multi-server hosting as is. Back that folder up with the database.
- Direct person-to-person messages are built but switched off (`canDirectMessage` in `src/lib/direct.ts`).
