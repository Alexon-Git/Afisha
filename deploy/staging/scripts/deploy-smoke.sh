#!/usr/bin/env bash
# Short, read-only post-deploy probe. The full staging smoke is for isolated QA only.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env.staging; set +a
base="http://127.0.0.1:${STAGING_PORT}"
gate=(-u "${GATE_USER:?}:${GATE_PASS:?}")
code() { curl -sS -o /dev/null -w '%{http_code}' --max-time 12 "$@"; }
for path in / /admin/login /api/health /api/articles/ /api/events/; do
  [[ $(code -H 'Authorization: Bearer arbitrary.token' "$base$path") == 401 ]]
  [[ $(code -H 'X-Afisha-Admin-Authorization: Bearer arbitrary.token' "$base$path") == 401 ]]
done
[[ $(code "${gate[@]}" "$base/") == 200 ]]
[[ $(code "${gate[@]}" "$base/admin/login") == 200 ]]
[[ $(code "${gate[@]}" "$base/api/health") == 200 ]]
[[ $(code "${gate[@]}" "$base/api/articles/") == 200 ]]
[[ $(code "${gate[@]}" "$base/api/events/") == 200 ]]
[[ $(code "${gate[@]}" -H 'X-Afisha-Admin-Authorization: Bearer arbitrary.token' "$base/api/auth/me") == 401 ]]
echo 'read-only staging smoke passed'
