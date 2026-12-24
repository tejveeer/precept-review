# Running the hosted app

How https://precepts.me is deployed, backed up and administered. None of this is needed to work on the code: see the [README](../README.md) for that.

## Deployment

Every merge to `main` that passes its checks updates the staging database, then the staging app on Cloudflare. It needs three repository secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `STAGING_DATABASE_URL`.

The landing page is https://precepts.me, and the app has every other address there, such as `/record`. `build:web` builds both into one folder, and `apps/app/public/_redirects` puts the landing page first. Someone already signed in is taken from it to their day.

`www.precepts.me` redirects to it (`apps/app/www`), and the first address, https://precept-review-staging.precepts.workers.dev, still works. The Cloudflare token needs **Workers Routes: Edit** on the `precepts.me` zone to connect the domain.

Sign-in returns only to addresses listed in Supabase under **Authentication → URL Configuration**. A new address needs its `/auth/callback` added there.

At precepts.me, Google returns to the app itself, so that Google shows `precepts.me`. This needs `https://precepts.me/auth/callback` among the **Authorized redirect URIs** of the web client in Google Cloud, and that client's ID, which is public, as `EXPO_PUBLIC_GOOGLE_CLIENT_ID` in `.github/workflows/ci.yml`. Without it, and at any other address, sign-in goes through Supabase and shows its address, so Supabase's own callback must stay on that list too.

## Checking requests

New requests in Meta are checked and reworded by Claude, in `apps/app/worker`. This needs an [Anthropic API key](https://platform.claude.com/settings/keys) as the repository secret `ANTHROPIC_API_KEY`; the next deployment picks it up. Without it, and when running locally, every request waits for an admin.

## Backups

Every night, the Backup action stores a copy of the live database in a private Cloudflare R2 bucket, `precepts-backups`, for at most 30 days. The Cloudflare token needs **Workers R2 Storage: Edit** for this. The copy is encrypted with the repository secret `BACKUP_PASSWORD`, which can't be read back from GitHub: without another record of it, no copy can be opened. GitHub emails when a backup fails.

A copy holds the data, not the tables, which the migrations make. To restore one, into a new Supabase project:

1. In Cloudflare, open **R2**, then `precepts-backups`, and download the copy. Check out the commit in its name.
2. Set `DATABASE_URL` to the new project's Session pooler address and `BACKUP_PASSWORD` to the password.
3. `pnpm exec supabase db push --remote="$DATABASE_URL"`
4. `scripts/restore.sh backup.sql.gpg`

It refuses a database that already has accounts, and changes nothing if it fails. Everyone then signs in again. The new project also needs its Google sign-in set up, and its address in `.github/workflows/ci.yml`.

## Admin page

`/admin` shows usage totals, what happens on the landing page, and errors. Admins open it from Meta, as Observability, and manage the requests there. Anyone else signed in can open it with the admin password.

One account, the superadmin, chooses the admins, under **View accounts**. It is the account that signs in with the address in the repository secret `SUPERADMIN_EMAIL`; each deployment applies it. To set it locally:

    SUPERADMIN_EMAIL=... psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/superadmin.sql

The first deployment after `ADMIN_INITIAL_PASSWORD` is added as a repository secret sets that password. Change it on the page afterwards. Later deployments never change it, so the secret can then be deleted.

If it is forgotten, run `delete from private.admin_password` in the Supabase SQL editor, set the secret again and re-run the last deployment. To set one locally:

    ADMIN_INITIAL_PASSWORD=... psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/initial-admin-password.sql

## Visitors

The landing page counts its own visits, scrolling and presses, shown on the admin page. Cloudflare **Web Analytics** adds where visitors come from and which public pages they view. It is on for `precepts.me` with the automatic setup, which adds Cloudflare's script to pages as they are delivered. `apps/app/public/_headers` keeps it out of the app: a new public page has to be named there to be measured.
