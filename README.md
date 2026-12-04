# SteelSetu — B2B steel marketplace

Monorepo for **steelsetu.com**: a B2B marketplace and industrial steel network (catalogue,
supplier directory, trust scores, calculators, RFQ/quotation flow and staff ERP portals).

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | The Next.js app that serves the public site and the admin/staff portals — **this is the deployable app** |
| `apps/api` | Small HTTP service (reads only `PORT`) |
| `packages/database` | Prisma schema plus the `db:*` migrate/seed/provision scripts |
| `packages/shared-types`, `packages/email-templates` | Shared types and email templates (no build step) |

npm workspaces + [Turborepo](https://turbo.build). Run everything from the **repo root**.

## Getting started

```bash
npm ci
cp apps/web/.env.example apps/web/.env.local   # then fill in the values
npm run dev                                    # turbo: web + api
```

Other root scripts: `npm run dev:web`, `npm run dev:api`, `npm run build`, `npm run lint`,
`npm run db:generate`, `npm run db:push`, `npm run db:seed`.

`apps/web/.env.local` is git-ignored. `.gitignore` ignores `.env*` with an exception for
`.env.example`, which holds **placeholders only** — never commit real secrets.

## Environment variables

**`apps/web/.env.example` is the source of truth for which keys exist.** It is kept in step
with `turbo.json` → `globalEnv` (the build-cache key list) and the secret map in
`.github/workflows/ci.yml`.

| Group | Keys | Notes |
| --- | --- | --- |
| Public, **needed at build time** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Without them `next build` fails with `supabaseUrl is required` — set them in the hosting environment too, not only locally. |
| Public, other | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_ENABLE_COMMUNITY` | `NEXT_PUBLIC_APP_URL` must match the Supabase project's `site_url` / `uri_allow_list`. |
| Server-only (admin/staff portals) | `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `STAFF_EMAIL`, `STAFF_PASSWORD`, `ADMIN_SESSION_SECRET` | Checked server-side; leave blank to disable that role. |
| Database package only | `DATABASE_URL`, `DIRECT_URL` | Not read by `apps/web`/`apps/api` — used by `packages/database` (Prisma schema + the `db:*` scripts). Use the pooled port for `DATABASE_URL` and the direct port for `DIRECT_URL`. |
| Runtime-provided | `NODE_ENV`, `PORT` | Set by the platform; not in `.env.example`. |

`NEXT_PUBLIC_APP_NAME` is informational — it is a display default kept for tooling and is not
read by any code.

## Verify before shipping

```bash
npx tsc --noEmit -p apps/web/tsconfig.json
npx tsc --noEmit -p apps/api/tsconfig.json
npm run build
```

CI (`.github/workflows/ci.yml`) runs exactly these on every push to `main` and every PR, and
fails early — printing key **names** only — when the two required build secrets are absent.

## Deploy on Vercel

- **Root Directory = `apps/web`.** This is the decisive setting: Vercel then installs from the
  repo root (where the lockfile lives) and builds that app.
- Add the same env **names** under the project's Environment Variables — at minimum the two
  build-time Supabase keys, plus the server-only and public keys the running app needs.
- **No `vercel.json` is required and none should be added.** `apps/web` imports no
  `@steelsetu/*` workspace package and no package under `packages/*` has a `build` script, so
  `turbo`'s `build.dependsOn: ["^build"]` has nothing to chain and `next build` stands alone.
  A speculative `vercel.json` risks breaking a working build.
