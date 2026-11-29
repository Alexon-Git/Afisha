#!/usr/bin/env bash
# Runs only after GitHub Environment approval, on the pinned SSH host.
set -euo pipefail
sha=${1:?}; staging_dir=${2:?}; release_dir=${3:?}; gate_user=${4:?}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$staging_dir" =~ ^/[A-Za-z0-9/_-]+$ ]]
[[ "$release_dir" == "/tmp/afisha-staging-$sha" ]]
umask 077
read -r gate_password
[[ -n "$gate_password" ]]
cd "$release_dir"
sha256sum -c afisha-release.tgz.sha256 >/dev/null
cd "$staging_dir"
[[ -f .env.staging && -f secrets/staging.htpasswd && -f docker-compose.staging.yml ]]
[[ $(stat -c '%a' .env.staging) == 600 ]]
# Bind-mounted into the container; nginx runs as a non-root user and must be able to read the hash.
[[ $(stat -c '%a' secrets/staging.htpasswd) =~ ^[0-7][0-7][4-7]$ ]]
set -a; . ./.env.staging; set +a
[[ "$COMPOSE_PROJECT_NAME" == afisha-staging && "$STAGING_BIND" == 127.0.0.1 ]]
[[ "$BACKEND_IMAGE" == afisha-staging/backend:* && "$PUBLIC_IMAGE" == afisha-staging/public:* && "$NGINX_IMAGE" == afisha-staging/nginx:* ]]
C() { docker compose --env-file .env.staging -f docker-compose.staging.yml "$@"; }
C config -q
C ps -q db | grep -q .
before=$(C exec -T db psql -U afisha -d afisha_staging -tAc 'select version_num from alembic_version' | tr -d '[:space:]')
[[ -n "$before" ]]
scripts/backup.sh "$staging_dir/backups"
cp docker-compose.staging.yml "$release_dir/previous-compose.yml"
old_backend=$BACKEND_IMAGE old_public=$PUBLIC_IMAGE old_nginx=$NGINX_IMAGE
docker load -i <(gzip -dc "$release_dir/afisha-release.tgz") >/dev/null
for image in backend public nginx; do docker image inspect "afisha-staging/$image:$sha" >/dev/null; done
new_head=$(docker run --rm --entrypoint alembic "afisha-staging/backend:$sha" heads | awk '{print $1}')
[[ "$new_head" =~ ^[0-9A-Za-z_]+$ ]]
install -m 600 "$release_dir/docker-compose.staging.yml" docker-compose.staging.yml
install -m 700 "$release_dir/scripts/backup.sh" scripts/backup.sh
install -m 700 "$release_dir/scripts/deploy-smoke.sh" scripts/deploy-smoke.sh
set_images() {
  BACKEND_REF=$1 PUBLIC_REF=$2 NGINX_REF=$3 python3 - <<'PY'
from pathlib import Path
import os, re, tempfile
p = Path('.env.staging')
s = p.read_text()
for key, ref in [('BACKEND_IMAGE', 'BACKEND_REF'), ('PUBLIC_IMAGE', 'PUBLIC_REF'), ('NGINX_IMAGE', 'NGINX_REF')]:
    s, count = re.subn(rf'(?m)^{key}=.*$', f'{key}={os.environ[ref]}', s)
    if count != 1:
        raise SystemExit(f'missing or duplicate {key}')
with tempfile.NamedTemporaryFile(mode='w', dir='.', prefix='.env.staging.', delete=False) as f:
    f.write(s)
    os.fchmod(f.fileno(), 0o600)
    temp = f.name
os.replace(temp, p)
PY
}
set_images "afisha-staging/backend:$sha" "afisha-staging/public:$sha" "afisha-staging/nginx:$sha"
# Explicit exports override values sourced from the previous .env in this shell.
export BACKEND_IMAGE="afisha-staging/backend:$sha" PUBLIC_IMAGE="afisha-staging/public:$sha" NGINX_IMAGE="afisha-staging/nginx:$sha"
C config -q
C stop backend public nginx
if ! C up -d; then failed=1; else failed=0; fi
if [[ $failed == 0 ]] && ! GATE_USER="$gate_user" GATE_PASS="$gate_password" scripts/deploy-smoke.sh; then failed=1; fi
if [[ $failed == 0 ]]; then
  echo "staging deploy and smoke passed: $sha"
  exit 0
fi
echo 'staging deploy/smoke failed; checking whether schema changed' >&2
after=$(C exec -T db psql -U afisha -d afisha_staging -tAc 'select version_num from alembic_version' 2>/dev/null | tr -d '[:space:]') || after=unknown
C stop backend public nginx || true
if [[ "$new_head" == "$before" && "$after" == "$before" ]]; then
  set_images "$old_backend" "$old_public" "$old_nginx"
  export BACKEND_IMAGE=$old_backend PUBLIC_IMAGE=$old_public NGINX_IMAGE=$old_nginx
  cp "$release_dir/previous-compose.yml" docker-compose.staging.yml
  C up -d || echo 'automatic application rollback failed; manual recovery required' >&2
else
  echo 'schema changed, may have changed, or is unknown; services stay stopped. Restore from the pre-deploy backup after review; no Alembic downgrade was run.' >&2
fi
exit 1
