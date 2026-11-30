#!/usr/bin/env bash
# Create .env.staging with random secrets and a Basic Auth file. Refuses to overwrite.
# Usage: init-env.sh <sha> [gate-user]   Writes private credentials, never prints them.
set -euo pipefail
cd "$(dirname "$0")/.."
sha=${1:?commit sha}; user=${2:-tester}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$user" =~ ^[A-Za-z_][A-Za-z0-9_-]*$ ]] || { echo 'invalid SHA or gate user' >&2; exit 1; }
[ ! -e .env.staging ] && [ ! -e secrets/staging.htpasswd ] && [ ! -e secrets/bootstrap-credentials.txt ] || { echo "staging credentials already exist; not overwriting" >&2; exit 1; }
umask 077; mkdir -p secrets
r() { openssl rand -hex "$1"; }
gate=$(r 12); admin=$(r 12)
sed -e "s/REPLACE_WITH_COMMIT_SHA/$sha/" \
    -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(r 24)/" \
    -e "s/^SECRET_KEY=.*/SECRET_KEY=$(r 32)/" \
    -e "s/^ADMIN_PASSWORD=.*/ADMIN_PASSWORD=$admin/" .env.staging.example > .env.staging
printf '%s:%s\n' "$user" "$(openssl passwd -apr1 "$gate")" > secrets/staging.htpasswd
# Only a salted hash; the container's nginx user must read it. secrets/ stays 700.
chmod 644 secrets/staging.htpasswd
printf 'gate user: %s\ngate password: %s\nadmin user: staging-admin\nadmin password: %s\n' "$user" "$gate" "$admin" > secrets/bootstrap-credentials.txt
chmod 600 secrets/bootstrap-credentials.txt
echo 'credentials saved to secrets/bootstrap-credentials.txt (mode 600)'
