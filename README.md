# Precept Review

A free daily review of the Buddhist precepts. Web first, then Android.

In early development. See [BRIEF.md](BRIEF.md) for the plan.

## Development

Needs Node 22 or later and pnpm.

    pnpm install
    pnpm check    # formatting, lint, types and tests

`packages/core` holds the date, precept, review and week rules, with no network or screen code.

`supabase/` holds the database: tables, privacy rules and save functions. Its tests need Docker:

    pnpm exec supabase db start
    pnpm test:db

They also run on ordinary Postgres if `TEST_DATABASE_URL` points to an empty local database.

`apps/app` is the app for web and Android. To run it, start Supabase, copy `apps/app/.env.example` to `apps/app/.env`, and fill in the values from `supabase status`:

    pnpm exec supabase start
    pnpm --filter @precept-review/app web

Its browser tests use the same two values, set as environment variables:

    pnpm test:e2e

## Deployment

Every merge to `main` that passes its checks updates the staging database, then the staging app on Cloudflare. It needs three repository secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `STAGING_DATABASE_URL`.

### Admin page

`/admin` shows usage totals and errors. Sign in, then enter the admin password.

The first deployment after `ADMIN_INITIAL_PASSWORD` (at least 12 characters) is added as a repository secret sets that password. Change it on the page afterwards. Later deployments never change it, so the secret can then be deleted.

If it is forgotten, run `delete from private.admin_password` in the Supabase SQL editor, set the secret again and re-run the last deployment. To set one locally:

    ADMIN_INITIAL_PASSWORD=... psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/initial-admin-password.sql
