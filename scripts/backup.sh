#!/usr/bin/env bash
# Writes an encrypted copy of the database's data to a file. Nothing unencrypted touches the disk.
#   DATABASE_URL=… BACKUP_PASSWORD=… scripts/backup.sh backup.sql.gpg
set -euo pipefail

file=${1:?Say which file to write}
: "${DATABASE_URL:?The database address is missing}"
if [ "${#BACKUP_PASSWORD}" -lt 16 ]; then
  echo "BACKUP_PASSWORD is missing or shorter than 16 characters." >&2
  exit 1
fi

# Sign-ins and one-time codes aren't worth keeping: people sign in again after a restore. The next
# deployment sets the review key.
skip=auth.audit_log_entries,auth.flow_state,auth.sessions,auth.refresh_tokens,auth.one_time_tokens
skip+=,auth.mfa_amr_claims,private.admin_sessions,private.review_key

pnpm --silent exec supabase db dump --data-only --use-copy --schema auth,public,private \
  --exclude "$skip" --remote="$DATABASE_URL" |
  gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
    --passphrase-fd 3 --output "$file" 3<<<"$BACKUP_PASSWORD"

# Opens it again, as a restore would, to see that it is whole.
gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 "$file" \
  3<<<"$BACKUP_PASSWORD" | awk '
    /^COPY "/ { table = $2; tables++; next }
    /^\\\.$/ { table = ""; next }
    table == "\"auth\".\"users\"" { accounts++ }
    { last = $0 != "" ? $0 : last }
    END {
      if (!tables || !accounts || last != "RESET ALL;") { print "The copy is not complete."; exit 1 }
      print "Copied " tables " tables."
    }'
