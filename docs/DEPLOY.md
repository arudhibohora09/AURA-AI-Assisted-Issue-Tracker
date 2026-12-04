# Deploying aura for free

Stack: **Render** (web app + chat server) · **Neon** (Postgres) · **Cloudflare R2** (uploaded files).
Free tiers change; confirm limits on each pricing page. Free Render services sleep when idle, so the
first visit after a quiet spell is slow, and chat reconnects after a nap.

## 1. Database (Neon)
1. Sign up at neon.tech, create a project, copy the **pooled connection string**.
2. Keep it for `DATABASE_URL` (it should end with `?sslmode=require`).

## 2. File storage (Cloudflare R2)
1. Cloudflare dashboard → R2 → create a bucket (e.g. `aura-uploads`). Keep it private.
2. R2 → Manage API tokens → create a token with **Object Read & Write** on that bucket.
3. Note: bucket name, S3 endpoint (`https://<account-id>.r2.cloudflarestorage.com`), access key id, secret.

Without `S3_BUCKET`, uploads stay on local disk and are lost whenever Render restarts the service.

## 3. Push the code to GitHub
Render deploys from a GitHub repository.

## 4. Render
1. render.com → New → **Blueprint** → pick the repo (it reads `render.yaml`, creating `aura` and `aura-chat`).
2. Fill the variables Render asks for.

**aura (web)**

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `APP_URL` | the web service URL, e.g. `https://aura.onrender.com` |
| `NEXT_PUBLIC_SOCKET_URL` | the chat service URL, e.g. `https://aura-chat.onrender.com` |
| `SOCKET_INTERNAL_URL` | same as `NEXT_PUBLIC_SOCKET_URL` |
| `BOOTSTRAP_ADMIN_PASSWORD` | a strong password for the first admin login |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | from R2 |
| `OPENAI_API_KEY` | optional; AI features show an error without it |
| `SMTP_*`, `MAIL_FROM` | optional; reminder and invoice emails need them |

`SESSION_SECRET` and `INTERNAL_RELAY_SECRET` are generated for the web service.

**aura-chat** needs the *same* `SESSION_SECRET` and `INTERNAL_RELAY_SECRET` as the web service
(copy them from the web service's Environment tab), plus `APP_URL`.

3. Deploy. The web build runs `prisma migrate deploy`, so the database tables are created automatically.

## 5. First login
Open `/login`, sign in as `admin` with `BOOTSTRAP_ADMIN_PASSWORD`. This creates the admin account once.
After that it signs in like any other account: change the password in Settings, then you can remove
`BOOTSTRAP_ADMIN_PASSWORD` from Render.

## 6. Domain
Render gives a free `*.onrender.com` address. For your own domain, buy one (about $10/year) and add it
under the service's Custom Domains; then update `APP_URL`.

## Before you share the link
- Set the real contact details in `src/lib/theme.ts` (`CONTACT_EMAIL` is still `hello@example.com`).
- Sign-ups are created inactive; an admin activates them under Users.
- Existing data from your local database is not copied. To start with it, use `pg_dump` / `psql` into Neon.
