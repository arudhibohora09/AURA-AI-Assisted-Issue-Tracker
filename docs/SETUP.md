# Setup

## Requirements

- Node.js 20 or newer (the dev script uses `node --env-file`)
- PostgreSQL (the app expects a database such as `techcrm` on `localhost:5432`)
- Optional: an OpenAI API key, or a local Ollama server, for the AI features

## Install

```bash
npm install
```

## Environment variables

Create a `.env` file in the project root.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string, used by Prisma |
| `SESSION_SECRET` | yes | Signs the session cookie and chat socket tokens |
| `INTERNAL_RELAY_SECRET` | yes | Shared secret for the Next.js app to push events to the socket server |
| `SOCKET_PORT` | no | Socket server port (default 4001) |
| `NEXT_PUBLIC_SOCKET_URL` | no | Where the browser connects for chat |
| `APP_URL` | no | Allowed web origin for the socket server (default `http://localhost:3000`) |
| `AI_PROVIDER` | no | `openai` (default) or `ollama` |
| `OPENAI_API_KEY` | for OpenAI | Enables AI features |
| `OLLAMA_BASE_URL` | no | Default `http://localhost:11434/v1` |
| `OLLAMA_MODEL` | no | Default `llama3.2` |
| `OLLAMA_VISION_MODEL` | no | Model that reads screenshots in the bug-report writer. Default `llama3.2-vision`; run `ollama pull llama3.2-vision` once (about 8 GB). With OpenAI the default is `gpt-4o-mini`, or set `OPENAI_VISION_MODEL` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | no | Outgoing e-mail for client logins, lead replies and invoices. Without them those e-mails are skipped and the screen says so |

The socket server refuses to start without `SESSION_SECRET` and `INTERNAL_RELAY_SECRET`.

## Database

```bash
npx prisma migrate dev     # apply migrations and generate the client
npx prisma db seed         # demo users, projects and tickets (prisma/seed.ts)
```

Optional analytics demo data: `prisma/seed-analytics-demo.ts` (run with `npx tsx prisma/seed-analytics-demo.ts`).

If you change `prisma/schema.prisma`, run `npx prisma migrate dev --name <change>`. If the dev server is running, restart it afterwards: regenerating the client under a live Turbopack server can crash it.

## Run

| Command | What it does |
|---|---|
| `npm run dev` | Web app (3000) and chat socket server (4001) together |
| `npm run dev:web` | Web app only |
| `npm run dev:socket` | Socket server only |
| `npm run build` then `npm start` | Production build and serve |
| `npx tsc --noEmit` | Type-check the whole project |

## First login

Staff sign in at `/login`, clients at `/business/login`. A built-in `admin` / `admin` account is created on first use of either screen. Change it immediately in any shared environment. Admins can then create staff users at `/admin/users` and client companies in the Directory (`/business/team/directory`). The business manager adds BD members at `/business/team/members`.

## GitHub (optional)

Open a project's **Development** page to get the webhook address (`https://<your-host>/api/webhooks/github`) and a per-project secret, then add the webhook in the GitHub repository. The host must be reachable from the internet, so GitHub cannot reach `localhost`; use a public address or a tunnel while testing. The ticket key and the repository can also be set from the new-sprint form. See [FEATURES.md](FEATURES.md#6-developers-and-github).

## Reminders and e-mail

Reminders appear in the notification bell without any setup. To also send them by e-mail, set the `SMTP_*` variables, turn e-mail on at **Settings > Reminders** (admin) and make sure each person has an e-mail on their profile. See [FEATURES.md](FEATURES.md#5-sprint-planning).

## Files

Chat attachments and project documents are written to `uploads/` in the project root and served only through `/api/uploads/...` after an access check. Back this folder up together with the database, and keep it out of source control.

## Troubleshooting

- **Chat not updating:** check that the socket server is running on port 4001 and that `INTERNAL_RELAY_SECRET` matches in `.env`. The client falls back to polling if the socket is down.
- **AI buttons return an error:** set `OPENAI_API_KEY` or `AI_PROVIDER=ollama`.
- **Turbopack panic after a Prisma change:** stop the dev server, delete `.next`, start again.
