#!/usr/bin/env bash
# Puts an encrypted copy in private storage on Cloudflare, where it is deleted by itself.
#   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… scripts/store-backup.sh backup.sql.gpg name.sql.gpg
set -euo pipefail

file=$(realpath "${1:?Say which file to store}")
name=${2:?Say what to call it}
bucket=precepts-backups
r2() { pnpm --silent --filter @precept-review/app exec wrangler r2 "$@"; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

r2 bucket info "$bucket" >"$work/info" 2>&1 || r2 bucket create "$bucket" --location enam

# Set every time, before anything is stored: the privacy page promises at most 30 days. Cloudflare can
# take a day to delete what has expired, so it expires after 29.
cat >"$work/rules.json" <<'JSON'
{
  "rules": [
    {
      "id": "delete-old-copies",
      "enabled": true,
      "conditions": { "prefix": "" },
      "deleteObjectsTransition": { "condition": { "type": "Age", "maxAge": 2505600 } }
    }
  ]
}
JSON
r2 bucket lifecycle set "$bucket" --file "$work/rules.json" --force

r2 object put "$bucket/$name" --file "$file" --remote --force
r2 object get "$bucket/$name" --file "$work/stored" --remote
cmp "$file" "$work/stored"
echo "Stored $name."
