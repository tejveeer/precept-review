#!/usr/bin/env bash
# Puts an encrypted copy into a new, empty database that has every migration. All or nothing.
#   DATABASE_URL=… BACKUP_PASSWORD=… scripts/restore.sh backup.sql.gpg
set -euo pipefail

file=${1:?Say which file to restore}
: "${DATABASE_URL:?The database address is missing}" "${BACKUP_PASSWORD:?The password is missing}"

if [ "$(psql "$DATABASE_URL" -XAtc "select exists (select from auth.users)")" != f ]; then
  echo "This database has accounts, or can't be read. Restore into a new one." >&2
  exit 1
fi

{
  # Migrations add a few rows of their own, which the copy also holds.
  cat <<'SQL'
do $$ begin
  execute (select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
    from pg_tables where schemaname in ('public', 'private'));
end $$;
SQL
  gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$file" \
    3<<<"$BACKUP_PASSWORD" || echo 'select 1 / 0;'
} | psql "$DATABASE_URL" -X -q -o /dev/null -v ON_ERROR_STOP=1 --single-transaction
psql "$DATABASE_URL" -XAtc "select 'Restored ' || count(*) || ' accounts.' from auth.users"
