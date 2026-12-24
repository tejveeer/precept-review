# Precepts

A free, non-profit daily review of the Buddhist precepts, at **[precepts.me](https://precepts.me)**.

- **Choose your precepts.** Start with the five or the eight, reword them, or add your own.
- **Record each day.** Mark each precept Stable, Fragile or Breached, with an observation if you like.
- **Review.** See a week or a month at a glance.

It works in any browser. Android comes next, and iOS if there is demand.

## Run it on your computer

Install [Node 22 or later](https://nodejs.org), [pnpm](https://pnpm.io/installation) and [Docker Desktop](https://www.docker.com/products/docker-desktop/), open Docker, then:

    pnpm install
    pnpm local

This starts a local database and opens the app at http://localhost:8081. Choose **Continue as a local tester**; Google sign-in works only on the hosted app. Changes to the code appear as you save them.

What you enter stays on your computer and is kept between runs. Press Ctrl+C to stop the app, and run `pnpm local:stop` to stop the database.

To open the landing page and the other public pages instead, which need no database:

    pnpm --filter @precept-review/site start

## Where things are

| Folder          | What it holds                                                                         |
| --------------- | ------------------------------------------------------------------------------------- |
| `apps/app`      | The app, made with Expo                                                               |
| `apps/site`     | The landing page and the privacy, terms, contact and delete account pages, with Astro |
| `packages/core` | The date, precept and review rules, with no network or screen code                    |
| `supabase`      | The database: tables, privacy rules and save functions                                |

[BRIEF.md](BRIEF.md) describes what the app does and why. [docs/operating.md](docs/operating.md) covers deployment, backups and the admin page.

## Contribute

Report a bug or suggest a change in [Issues](https://github.com/tejveeer/precept-review/issues). For anything larger than a small fix, please open an issue before writing code, so that we can agree on it first.

1. Read [BRIEF.md](BRIEF.md) for the scope and the rules.
2. Fork the repository and make your change on a branch.
3. Run `pnpm check`, which covers formatting, lint, types and tests.
4. Open a pull request.

Some things to know:

- The landing page copies the look of the app's screens by hand, and uses its photographs. Change both together.
- When a tab or feature changes, update the tour too, in `apps/app/src/data/tour-steps.ts`.
- Keep the privacy page true to what the app stores and shares.
- Never edit a database migration that has been merged. Add a new one.
- Never commit passwords, keys or anyone's real entries.

### Database tests

These need Docker:

    pnpm exec supabase db start
    pnpm test:db

They also run on ordinary Postgres if `TEST_DATABASE_URL` points to an empty local database.

### Browser tests

GitHub does not run these. Run them yourself after changing a screen. With the local database running, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the values from `pnpm exec supabase status`, set the admin password to `browser-tests-only` and the superadmin to `superadmin@example.test` ([how](docs/operating.md#admin-page)), then:

    pnpm test:e2e

## Licence

The code is under the [MIT licence](LICENSE). The photographs in `apps/app/assets/pictures`, and the sharing image made from one, `apps/site/public/landing-card.jpg`, are not covered by it. The words journal keys are made of, in `packages/core/src/journal-words.ts`, are the [EFF's](https://www.eff.org/dice), under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/).
