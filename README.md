# aura (Tech-crm-ai)

aura is an internal project-management and bug-tracking CRM for a software team, with a separate portal for its business clients. Staff plan sprints, move work through a delivery pipeline, chat in real time and report on quality. Clients log in to a restricted portal to raise concerns and message the team.

This is the main document. Detail lives in `docs/`:

| Document | What it covers |
|---|---|
| [docs/SETUP.md](docs/SETUP.md) | Install, environment variables, database, running locally |
| [docs/FEATURES.md](docs/FEATURES.md) | Every feature, module by module, and how to use it |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Tech stack, folder layout, auth, real-time chat, AI, conventions |
| [docs/DATABASE.md](docs/DATABASE.md) | Data model, enums, relations, migration history |
| [docs/API.md](docs/API.md) | Every HTTP endpoint, method and purpose |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | What was built, in order, including the latest sprint-planning and calendar work |

## At a glance

- **Stack:** Next.js 16 (Pages Router, Turbopack), React 19, TypeScript, Prisma 7 on PostgreSQL, Socket.IO, ExcelJS, OpenAI (or local Ollama).
- **Two audiences:** staff (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA`, `SALES`) use the main app; `CLIENT` accounts use `/business`.
- **Core objects:** Projects contain work items (tasks). Work items move through an 11-state pipeline and can belong to a sprint.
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

- **Projects and teams:** per-project roster with Lead, QA and Developer roles.
- **Kanban board** with the full status pipeline, subtasks, assignees, deadlines, deploy target, risk and priority.
- **Work item types:** Story, Feature, Improvement, Epic, Change Request, Bug Fix, Issue, Misc and Client Concern, with story points.
- **Sprint planning:** Planned, Active, Completed lifecycle; backlog panel; carry-over on completion; velocity; burndown chart; Excel bulk import.
- **Bugs list:** defects tracked separately from sprints.
- **Collaboration:** per-project team chat (real-time), mentions, comments, notifications, attachments (image, file, voice, audio, video), ticket presence ("someone has this open"), time logging.
- **Client portal:** business directory, client accounts, private client-to-staff threads, client-raised concerns that become tickets.
- **Reports and analytics:** dashboards, QA performance, monthly summaries, Excel exports.
- **AI helpers:** bug-report generation, ticket summaries, triage and risk suggestions, monthly summary, QA insight.
- **Calendar:** global AD / BS (Bikram Sambat, Nepali) switch for date display and date pickers.

## Known caveats

- A built-in `admin` / `admin` login is bootstrapped on first use. Change or remove it before any shared or production deployment.
- The status workflow is the bug-fix pipeline (QA Testing, Verification and so on) for every work item type.
- The Next.js version in this repo has breaking changes from older versions. Read the guides in `node_modules/next/dist/docs/` before changing framework-level code (see `AGENTS.md`).
- `taskPresence.upsert` can throw a unique-constraint error when two heartbeats race; it is logged but does not break the page.
- Uploaded files are stored on local disk under `uploads/`, which is not suitable for multi-server hosting as is.
