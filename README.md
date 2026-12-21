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
