# Changelog

Newest first. Dates follow the migration names.

## Fix: generated bug reports always have steps, actual and expected results

Small local models often returned the tester's notes unchanged. **Generate** now asks for each part as its own field (JSON schema) and the app lays out the report: Summary, Preconditions, Environment, Steps to Reproduce, Actual Result, Expected Result (`src/lib/ai/bugReportPrompt.ts`).

## Tickets shared between linked projects (web and mobile)

- An admin links projects that build the same product on **Edit project → Linked projects**.
- A ticket can go on several of them: tick them on the new-ticket form, or press **+ Add to …** on a ticket. Each project gets its own copy with its own key, status, sprint and assignees.
- Title, description, type, priority, severity and deadline stay the same on every copy; comments and files are shown together. Board cards show the other project's status.
- Sub tasks and client issues cannot be shared. Unlinking stops new sharing; existing shared tickets stay connected.
- Migration `20261030000000_linked_projects_shared_tickets`; logic in `src/lib/sharedTickets.ts`.

## Paste screenshots with Ctrl+V everywhere

- **One shared paste helper.** `src/lib/pasteFiles.ts` reads every file on the clipboard (snipping-tool screenshots, images copied from a page, files copied in Explorer) and names pasted images `screenshot-<date>-<time>.png`. `src/hooks/usePasteFiles.ts` lets a page or a box take pasted files; one document listener hands the paste to the claim used last, ignores claims that are not on screen, and leaves text pastes alone. `pasteFilesHandler` is for a single field.
- **Chat boxes (`ChatComposer`)** now show a **preview tray** for pasted files, with a remove button and a caption (the typed text); Enter or Send sends them. Before, a pasted file went out at once with no preview. It also works with nothing focused on the page, and applies to the project chat, developer chat, client conversation and portal chat.
- **New ticket form:** Ctrl+V from any field attaches the screenshot (the AI reads it on Generate). **Ticket page:** Ctrl+V anywhere attaches it to the ticket and shows a confirmation. **Files page:** Ctrl+V files it as a project document. **Client portal:** Ctrl+V attaches it to the concern. **Profile photo / logo:** click the box and paste.
- Checked in a real browser with a real clipboard image (8 checks on the staff side, 3 in the client portal) on temporary data that was deleted afterwards. The profile-photo paste is covered by the type check only.

## Bug reports from screenshots

- **Generate now reads screenshots.** On the new-ticket form (bug types) a tester can press **+ Screenshot** or paste an image into the steps box, then press Generate with a screenshot, with steps, with both, or with only a short explanation. A vision model reads up to three images and writes the report in the usual format plus a **Screenshot Findings** section. It looks for duplicate entries, layout and UX problems and visible errors, and says only what it can see.
- The form shows what the AI saw (kind of problem, one sentence, short findings) and fills an empty steps box with that sentence. The images are shrunk in the browser (longest side 1280 px, JPEG) and still uploaded as ticket attachments.
- **Vision model:** `OLLAMA_VISION_MODEL` (default `llama3.2-vision`, a one-time `ollama pull`) or `OPENAI_VISION_MODEL` (default `gpt-4o-mini`). Text-only generation keeps using the normal model. If the vision model is not installed the API answers with the command to install it.
- Code: `src/lib/ai/bugReportPrompt.ts` (screenshot rules and the extra fields), `src/pages/api/ai/generate-report.ts` (images, 12 MB body limit, validation), `src/lib/openai.ts` (`AI_VISION_MODEL`), `src/pages/projects/[slug]/tasks/new.tsx`. No schema change.

## Automatic release versions (X.Y.Z.A)

- **A project gets its next version when a production release is identified**: a successful production deployment, or, for projects that send no deployment events, commits reaching the production branch. The version has four numbers: **X** major (a ticket a lead marked *Architectural change*), **Y** minor (Feature, Story, Epic, Improvement, Change Request), **Z** bug fix (Bug Fix, Issue, Client Concern) and **A** patch (Miscellaneous). The highest level among the tickets the release completed decides which number goes up, and the numbers after it reset to 0. The first release gets the project's start version, `1.0.0.0` unless a lead changes it before then.
- A release contains the completed tickets that have not shipped before; a release with no tickets is not made, a failed deployment is not a release, and the same GitHub delivery never makes two releases. The creator, assignees and project leads are notified.
- **Where it shows:** Development page section *5. Versions and releases* (rules, current version, start version, history with tickets), the latest version next to the project name on the board, and a *Released in X.Y.Z.A* chip on each shipped ticket.
- **The flag:** *Architectural change* on the new-ticket form and the ticket edit form. Only a lead, project manager or admin can set it, and it cannot change after the ticket shipped.
- Code: `src/lib/versions.ts` (pure rules), `src/lib/releases.ts`, hooks in `src/lib/github.ts`. Migration `20261029010000_project_releases` adds `Release`, `ReleaseLevel`, `Project.startVersion`, `Task.architecturalChange` and `Task.releaseId`. API: `start-version` action on the development endpoint, and `architecturalChange` on ticket create and edit.
- Checked with unit tests of the rules and two end-to-end runs with signed GitHub messages (a production deployment, and pushes to the production branch) on a temporary project that was deleted afterwards.

## GitHub in sprint planning, documentation and proposal refresh

- **GitHub box on the new-sprint form.** On `/sprints` and `/projects/<slug>/sprints/new` a **GitHub for this sprint** box shows the project's ticket key and repository. A lead, project manager or admin can set the key and link the repository there, using the existing `POST /api/projects/[slug]/development` actions `prefix` and `connect`; everyone else is told to ask the lead. New component `src/components/SprintGithubLink.tsx`. No schema change. Each ticket already has a unique `number`, so its key (`ANCH-42`) is unique across the system.
- **Settings documented as built.** Reminder rules and the default calendar are workspace settings only an admin can change; profile (name, username, e-mail, photo, post, company details, working days) and password are personal. The old text said each person chose their own lead time.
- **Documentation.** `docs/API.md` now lists the client portal routes and the switched-off direct-message routes, and the `GET` of the development endpoint. `docs/FEATURES.md` has screenshots from the running system in `docs/screenshots/`. `docs/ARCHITECTURE.md` lists the newer library modules, hooks and components.
- **Proposal.** `docs/aura-project-proposal-final.docx` is a plain-format edition for submission with every feature, and screenshots of the new screens. The earlier edition, `aura-project-proposal-updated.docx`, is kept.

## QA, BD and file features: documentation refresh

- **BD can raise an issue for developers** without waiting for a client concern: **+ New issue for developers** on the client desk, backed by `POST /api/business/team/projects/[id]/issues`. It creates an `ISSUE` ticket in the project's backlog, records "Raised by <name> (business development)" in its history and notifies the project's members, leads and managers. Forwarding a client concern (with BD's own title, brief and chosen files) already existed.
- **Documentation** (`README.md` and all of `docs/`) was rewritten to cover the QA bug-report flow, sprint planning, GitHub linking, team communication, the files library, the BD area, client portal, leads and billing. The API, database and architecture pages now list the newer routes, tables and migrations. The proposal was refreshed as `docs/aura-project-proposal-updated.docx`.

## Project documents and the Files page

- New **Files** page per project (`/projects/<slug>/files`, and `/business/team/projects/<slug>/files` for BD) that gathers the document library with files from the project chat, tasks, the developer chat and, for BD only, client conversations and concerns. Filters by type and source; search by name, person, folder, note or chat. "My files" at `/files`.
- New **document library**: file PDFs, specs, contracts and reports under a folder (General, Requirements, Design, Contracts, Reports, Meeting notes, Other) with an optional note; open, download, and remove (uploader, project manager or admin). Table `ProjectDocument`, migration `20261013010000_project_documents`, routes `POST /api/projects/[slug]/documents` and `DELETE .../documents/[id]`, and `GET /api/files?project=<slug>`.
- `GET /api/uploads/[...path]` now also authorises library documents and supports byte ranges so video and audio seek.

## One message box for every chat

- A single `ChatComposer` with `MessageBody` and `AttachmentView` now serves the project chat, the developer chat, the client conversation and the client desk: photos and videos play in place, any file becomes a card with Open and Download, voice notes record with a timer, links are clickable with a preview card, @mentions are chosen with the keyboard, and files can be dragged or pasted in. Upload cap raised to 100 MB; new `VIDEO` and `AUDIO` attachment kinds.
- Direct person-to-person messages were built (`DirectThread`, `DirectMessage`) and then switched off by decision; the page and navigation were removed and every route refuses.

## Business development desk

- The client desk was simplified: a compact header, concerns across the full width, short action buttons (Forward to developers, Ask the client, Resolve myself, Decline). Conversations moved to their own page, `/business/team/clients/<id>/messages`, with Client and Developers tabs. The clients list gained a **Message** button beside **Desk**, uses the full page width with aligned columns, and the business shell accepts a `wide` option.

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
