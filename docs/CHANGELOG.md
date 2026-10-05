# Changelog

Newest first. The repository has a single commit ("first commit") and all work below is uncommitted at the time of writing. Dates follow the migration names.

## Public landing page

- `/` is now the aura marketing page (it used to redirect to the app): hero, a static board preview, feature cards, the sprint hand-off section with a sample burndown, AI helpers, roles, About, Contact and a footer. Signed-in staff see "Open app" instead of "Sign in". Code: `src/pages/index.tsx` and `src/styles/landing.module.css`.
- "Book a demo" and "Contact us" open an email to `CONTACT_EMAIL` in `src/lib/theme.ts`, which is a placeholder (`hello@example.com`) to replace. The board and burndown on the page are illustrative mock-ups, not live data. There are no Privacy or Terms pages yet, so the footer has no links to them.

## Business portal in the aura brand

- The client portal now uses the same aura palette as the staff app (it had its own sky-blue palette): Indigo buttons and links, Paper background, Mist borders, the official logo in the header and on the login page, and a mint underline on the active nav link. `CLIENT_COLORS` in `src/lib/theme.ts` now points at the aura colours; `muted` is a softened ink for secondary text.

## Mint highlights

Brand Mint `#3DDC97` now marks success and "done" across the app: sprint progress bars, the Completed status (board column edge, dots, pills), Completed and on-track badges, success numbers on the project board and reports, the settings "saved" message, the unread-notification badge, and a mint edge on the active sidebar link. `COLORS.mint`, `mintTint` and `mintText` are in `src/lib/theme.ts`. `mintTint` (`#E3F9EF`) and `mintText` (`#12805A`) are not in the guidelines; they are a pale background and a readable green for text, because Mint itself is too light to read on white.

## Renamed to aura, with the brand applied

- The product is now **aura** (was BugFlow): `BRAND_NAME`, package name, README, page title.
- Colours follow the brand guidelines v1.0: Indigo `#5B4BFF`, Ink `#15132B`, Mist `#E3E1F5`, Mint `#3DDC97`, Paper `#F6F6FB`, Indigo light `#9D93FF`, in `src/lib/theme.ts` (`AURA_COLORS`) and `globals.css`. Headings use Unbounded; body text stays Inter. A deeper indigo `#4A3BE0` (not in the guidelines) is used for hover states.
- New `Logo` component (Progress Halo ring and wordmark, light and reversed variants) in the sidebar and on the login and sign-up pages; `public/favicon.svg` app icon.
- The official logo kit is in use: SVG logos in `public/brand/`, favicons and web manifest in `public/`, and the link-preview image `public/aura-og-image-1200x630.png`. The `Logo` component serves the primary logo on light backgrounds and the reversed logo in the dark sidebar. The tagline "progress you can feel." sits under the logo on the login and sign-up pages and in the page metadata. Warning and status colours (priority, bug type, production) stay amber and red on purpose. The client portal keeps its separate blue palette.

## BS on the dashboard

- Client Reported Bugs date picker and text, and the Monthly summary month/year pickers, now follow the AD/BS switch. `DateInput` gained a `max` prop; `POST /api/ai/monthly-summary` accepts a BS month.

## Sprint hand-off deadlines, reminders and Settings

- Sprints have developer-submission and QA-handover dates besides the sprint deadline, set on the create and edit forms (BS-aware) and validated for order.
- New **Settings** page and sidebar link: reminder lead time per user (1, 2, 3, 5 or 7 days), plus the AD/BS switch.
- Lazy reminder generation in `src/lib/reminders.ts`, triggered from `GET /api/notifications`; deduplicated with `Notification.dedupeKey`. New `REMINDER` notification type.
- Migration `20261001170000_sprint_milestones_and_reminders`.

## AI duplicate-bug detection

- `POST /api/projects/[slug]/duplicate-check` and `src/lib/duplicates.ts`; warning panel on the new-item form for bug types. See FEATURES.md for behaviour.

## Sales role, Change Request and Issue

- New `SALES` (Sales / BD) staff role, selectable in `/admin/users`. It has the same access as Developer and QA; permissions specific to sales are not defined yet.
- New ticket types `CHANGE_REQUEST` (planned work) and `ISSUE` (treated as a bug type: severity, steps to reproduce, bug analytics, Bugs page).
- Migration `20261001155008_sales_role_change_request_incident`, then `..._rename_incident_to_issue` renamed the type to `ISSUE` (label "Issue") in place, so no data was lost.

## Earlier in the latest session: sprint planning rework, bugs list, burndown, BS calendar

### Sprint planning is no longer bug-centric
Sprints now plan any kind of work, modelled loosely on Jira.

- **Sprint lifecycle:** `SprintStatus` (`PLANNED`, `ACTIVE`, `COMPLETED`), `Sprint.completedAt`, and `POST .../sprints/[sprintId]/lifecycle` with `start` and `complete` actions. One active sprint per project. Completing moves unfinished items to the backlog or another open sprint.
- **New work item types:** `STORY`, `EPIC`, `IMPROVEMENT`, added to `FEATURE`, `BUG_FIXES`, `MISCELLANEOUS`, `CLIENT_CONCERN`. Shared labels and colours in `src/lib/taskTypes.ts` replaced three duplicated copies.
- **New-item form:** bug types show Steps to reproduce, Severity and the AI report button; other types show Description and Story points. Default type is Story when created from a sprint.
- **Story points:** `Task.storyPoints`, editable on the new-item form and the task detail page, totalled per sprint, and used for average velocity over the last three completed sprints.
- **Backlog panel** on the sprint page with multi-select add, replacing the single dropdown.
- **Excel import and template:** new Story Points column, Severity renamed "Severity (bugs only)" and ignored for non-bugs, sheet renamed "Work items", default type Story.
- **Wording:** "tickets" became "work items" on the sprint pages.
- **Migration:** `20261001145041_sprint_lifecycle_story_points_types`. Existing sprints became `PLANNED`.

### Bugs tracked separately
- New page `/projects/<slug>/bugs` for Bug Fix and Client Concern items, with Open, Resolved and All filters.
- Sprints and Bugs buttons added to the project header.

### Burndown chart
- `src/lib/burndown.ts` and `src/components/BurndownChart.tsx`; shown on Active and Completed sprints. Computed from `TaskStatusEvent` completion dates, with no new tables.

### AD / BS (Nepali) calendar
- Added the `nepali-date-converter` dependency.
- `src/lib/calendar.ts` (conversion and formatting), `src/hooks/useCalendarMode.ts` (saved preference), `CalendarToggle` (top bar) and `DateInput` (AD native picker or BS dropdowns).
- Converted: sprint, deadline, export and report date pickers, and the date displays on sprint pages, project board, task detail, client pages and the business home.
- Left in AD by decision: timestamps with times, dashboard bug-date picker and month labels, burndown axis.

### Documentation
- Added `README.md` and `docs/` (setup, features, architecture, database, API, changelog).

### Run notes
- Dev server restarted after a Turbopack panic caused by regenerating the Prisma client while it was running.
- Known issue observed in the dev log: `taskPresence.upsert` raising a unique-constraint error under concurrent heartbeats.

## Earlier work (from migration history and code)

| Date | Work |
|---|---|
| 2026-08-23 | Initial schema; 11-state status workflow with history |
| 2026-08-25 | Subtasks, time logging, discussion, project chat, notifications |
| 2026-09-13 | Project teams (Lead, QA, Developer) and attachments |
| 2026-09-16 | Business directory and client accounts; task attachment kinds and task types; subtask descriptions and mentions; subtasks reworked as tasks |
| 2026-09-17 | Client direct messages |
| 2026-09-22 | Deploy target; ticket presence |
| 2026-09-26 | Client message attachments and mentions; attachment captions |
| 2026-09-27 | Auto-increment ticket display number |
| 2026-09-30 | Sprint planning (sprints, task linking, deadline badges, Excel import and template) |

Also built over this period: dashboards and QA analytics, monthly summary and QA insight (AI), Excel exports, the analytics demo seed, and the AI bug-report, summary and triage helpers.
