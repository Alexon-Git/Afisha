#!/usr/bin/env bash
# First installation of the staging stack on an EMPTY server directory.
# Update path is deploy-release.sh, which refuses to run when the database is not
# already serving alembic_version; this script is the opposite and stops if a
# staging project already exists.
#
# Runs on the server, after images were built elsewhere and transferred as a
# checksummed archive. It never builds images, never touches other Compose
# projects and never removes images, volumes or caches.
#
# Usage (stdin receives the gate password, one line):
#   bootstrap-release.sh <sha> <staging-dir> <release-dir> <gate-user> \
#     <other-compose-projects, comma separated, or "-">
set -euo pipefail
sha=${1:?}; staging_dir=${2:?}; release_dir=${3:?}; gate_user=${4:?}; others=${5:?}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$staging_dir" =~ ^/[A-Za-z0-9/_-]+$ ]]
[[ "$release_dir" == "/tmp/afisha-staging-$sha" ]]
[[ "$others" =~ ^[A-Za-z0-9_,-]+$ ]]
umask 077
read -r gate_password
[[ -n "$gate_password" ]]

# Conservative floors for a 1 GiB host that already runs another service.
# These are floors, not targets: the script stops instead of squeezing the host.
MIN_AVAILABLE_MIB=350
MAX_SWAP_USED_MIB=350
MIN_FREE_DISK_MIB=1500
MAX_LOAD_PER_CPU=2

cd "$release_dir"
sha256sum -c afisha-release.tgz.sha256 >/dev/null
for image in backend public nginx; do docker image inspect "afisha-staging/$image:$sha" >/dev/null; done

cd "$staging_dir"
[[ -f .env.staging && -f secrets/staging.htpasswd && -f docker-compose.staging.yml ]]
mode_of() { stat -c '%a' "$1" 2>/dev/null || stat -f '%OLp' "$1"; }
[[ $(mode_of .env.staging) == 600 ]]
[[ $(mode_of secrets/staging.htpasswd) =~ ^[0-7][0-7][4-7]$ ]]
set -a; . ./.env.staging; set +a
[[ "$COMPOSE_PROJECT_NAME" == afisha-staging && "$STAGING_BIND" == 127.0.0.1 ]]
[[ "$BACKEND_IMAGE" == "afisha-staging/backend:$sha" && "$PUBLIC_IMAGE" == "afisha-staging/public:$sha" && "$NGINX_IMAGE" == "afisha-staging/nginx:$sha" ]]
C() { docker compose --env-file .env.staging -f docker-compose.staging.yml "$@"; }
C config -q

# A bootstrap is only valid once. An existing project must go through the update path.
if docker ps -aq --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" | grep -q .; then
  echo 'staging project already exists; bootstrap refused, use the update path' >&2
  exit 1
fi

# Resource gate. Prints one line of measurements so the decision is auditable.
available_mib=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
swap_used_mib=$(awk '/^SwapTotal:/ {t=$2} /^SwapFree:/ {f=$2} END {print int((t-f)/1024)}' /proc/meminfo)
free_disk_mib=$(df -Pm / | awk 'NR==2 {print $4}')
load1=$(awk '{print $1}' /proc/loadavg)
cpus=$(nproc)
echo "pre-start: available=${available_mib}MiB swap_used=${swap_used_mib}MiB disk_free=${free_disk_mib}MiB load=${load1}/${cpus}"
awk -v a="$available_mib" -v s="$swap_used_mib" -v d="$free_disk_mib" -v l="$load1" -v c="$cpus" \
    -v A="$MIN_AVAILABLE_MIB" -v S="$MAX_SWAP_USED_MIB" -v D="$MIN_FREE_DISK_MIB" -v L="$MAX_LOAD_PER_CPU" \
    'BEGIN { if (a < A || s > S || d < D || l > c*L) exit 1 }' \
  || { echo 'resource floor not met; bootstrap stopped before touching Docker' >&2; exit 1; }

# The published port must be free and loopback-only is enforced by the compose file above.
if ss -ltn "sport = :$STAGING_PORT" | awk 'NR>1 {found=1} END {exit !found}'; then
  echo "port $STAGING_PORT already in use; bootstrap stopped" >&2
  exit 1
fi

# The staging subnet must not overlap any existing Docker network, including the bot's.
python3 - "$STAGING_INTERNAL_SUBNET" "$STAGING_NGINX_IP" <<'PY'
import ipaddress, json, subprocess, sys
mine = ipaddress.ip_network(sys.argv[1])
assert ipaddress.ip_address(sys.argv[2]) in mine
ids = subprocess.check_output(["docker", "network", "ls", "-q"], text=True).split()
if ids:
    for net in json.loads(subprocess.check_output(["docker", "network", "inspect", *ids], text=True)):
        for cfg in (net.get("IPAM") or {}).get("Config") or []:
            if "Subnet" in cfg and ipaddress.ip_network(cfg["Subnet"]).overlaps(mine):
                sys.exit(f"subnet overlaps network {net['Name']}")
PY

# Record the state of the other projects before we start anything. Their container
# ids must be identical afterwards; this script never restarts or recreates them.
snapshot() {
  docker ps -a --filter "label=com.docker.compose.project=$1" \
    --format '{{.ID}} {{.Status}}' | sort
}
before=$(mktemp)
if [[ "$others" != "-" ]]; then
  IFS=',' read -ra projects <<< "$others"
  for project in "${projects[@]}"; do snapshot "$project"; done > "$before"
fi

# Abort conditions re-checked between stages. On failure everything we started is
# stopped, but volumes and images are kept for inspection.
stage_ok() {
  local now available swap
  now=$(mktemp)
  if [[ "$others" != "-" ]]; then
    for project in "${projects[@]}"; do snapshot "$project"; done > "$now"
    if ! cmp -s "$before" "$now"; then
      echo "other project changed state during bootstrap; stopping staging" >&2
      cat "$before" "$now" >&2
      return 1
    fi
  fi
  if docker events --since 120s --until 0s --filter type=container --filter event=oom \
    --format '{{.Actor.Attributes.name}}' 2>/dev/null | grep -q .; then
    echo 'OOM event observed; stopping staging' >&2
    return 1
  fi
  available=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
  swap=$(awk '/^SwapTotal:/ {t=$2} /^SwapFree:/ {f=$2} END {print int((t-f)/1024)}' /proc/meminfo)
  echo "after $1: available=${available}MiB swap_used=${swap}MiB"
  [[ "$available" -ge 200 && "$swap" -le 450 ]]
}

bring_up() {
  if ! C up -d --no-deps "$1"; then return 1; fi
  if ! stage_ok "$1"; then return 1; fi
}

failed=0
bring_up db || failed=1
if [[ $failed == 0 ]]; then
  for _ in $(seq 30); do C exec -T db pg_isready -U afisha -d afisha_staging >/dev/null 2>&1 && break; sleep 2; done
  # The database must be empty. Stamping or migrating over an unknown schema is forbidden.
  tables=$(C exec -T db psql -U afisha -d afisha_staging -tAc \
    "select count(*) from information_schema.tables where table_schema='public'")
  [[ "$tables" == 0 ]] || { echo "database is not empty ($tables tables); bootstrap stopped" >&2; failed=1; }
fi
if [[ $failed == 0 ]]; then
  bring_up migrate || failed=1
  if [[ $failed == 0 ]] && ! C ps -a --format '{{.Service}} {{.State}}' | grep -qx 'migrate exited'; then
    echo 'migrate did not complete' >&2; failed=1
  fi
fi
if [[ $failed == 0 ]]; then
  head_rev=$(docker run --rm --entrypoint alembic "afisha-staging/backend:$sha" heads | awk '{print $1}')
  applied=$(C exec -T db psql -U afisha -d afisha_staging -tAc 'select version_num from alembic_version' | tr -d '[:space:]')
  [[ -n "$head_rev" && "$applied" == "$head_rev" ]] || { echo "migration head mismatch: applied=$applied image=$head_rev" >&2; failed=1; }
fi
for service in backend public nginx; do
  [[ $failed == 0 ]] || break
  bring_up "$service" || failed=1
done
if [[ $failed == 0 ]] && ! GATE_USER="$gate_user" GATE_PASS="$gate_password" "$(dirname "$0")/deploy-smoke.sh"; then failed=1; fi

if [[ $failed == 0 ]]; then
  echo "staging bootstrap passed: $sha"
  exit 0
fi
echo 'bootstrap failed; stopping staging services, keeping volumes and images for inspection' >&2
C stop db backend public nginx >/dev/null 2>&1 || true
exit 1
