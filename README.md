# Precept Review

A free daily review for the constraints you choose to live by. Web first, then Android.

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
