#!/usr/bin/env bash
# One-time install into an empty staging Compose project. Release images are built
# elsewhere. The gate password is read from stdin; no secret is printed.
set -euo pipefail
sha=${1:?SHA required}; staging_dir=${2:?staging directory required}
release_dir=${3:?release directory required}; gate_user=${4:?gate user required}
others=${5:--}
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$staging_dir" =~ ^/[A-Za-z0-9/_-]+$ ]]
[[ "$release_dir" == "/tmp/afisha-staging-$sha" ]]
[[ "$gate_user" =~ ^[A-Za-z_][A-Za-z0-9_-]*$ ]]
[[ "$others" == - || "$others" =~ ^[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*$ ]]
umask 077
read -r gate_password
[[ -n "$gate_password" ]]

die() { echo "bootstrap: $*" >&2; exit 1; }
mode_of() { stat -c '%a' "$1" 2>/dev/null || stat -f '%OLp' "$1"; }
[[ -d "$release_dir" && -f "$release_dir/afisha-release.tgz" && -f "$release_dir/afisha-release.tgz.sha256" ]] || die 'release archive missing'
cd "$staging_dir"
[[ -f .env.staging && -f secrets/staging.htpasswd && -f docker-compose.staging.yml ]] || die 'staging configuration missing'
lock_dir="$staging_dir/.bootstrap.lock"
mkdir "$lock_dir" 2>/dev/null || die 'another bootstrap is active or left a lock; inspect before retrying'
trap 'rmdir "$lock_dir" 2>/dev/null || true' EXIT
[[ $(mode_of .env.staging) == 600 ]] || die 'unsafe .env.staging permissions'
[[ $(mode_of secrets/staging.htpasswd) =~ ^[0-7][0-7][4-7]$ ]] || die 'unsafe or unreadable htpasswd permissions'
set -a; . ./.env.staging; set +a
[[ "$COMPOSE_PROJECT_NAME" == afisha-staging && "$STAGING_BIND" == 127.0.0.1 && "$STAGING_PORT" =~ ^[0-9]{1,5}$ ]] || die 'unexpected project or bind'
[[ "$BACKEND_IMAGE" == "afisha-staging/backend:$sha" && "$PUBLIC_IMAGE" == "afisha-staging/public:$sha" && "$NGINX_IMAGE" == "afisha-staging/nginx:$sha" ]] || die 'image tags do not match approved SHA'
C() { docker compose --env-file .env.staging -f docker-compose.staging.yml "$@"; }
C config -q || die 'invalid Compose configuration'
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME") ]] || die 'staging already exists; use update path'

# Inspect exact names; labels and an empty list are never evidence that these
# running containers survived the bootstrap. Include optional projects too.
protected() {
  local name details
  for name in club-bot club-caddy-1; do
    details=$(docker inspect --type container --format '{{.Id}} {{.State.Status}}' "$name") || return 1
    [[ "$details" =~ ^[0-9a-f]{64}\ running$ ]] || return 1
    printf '%s %s\n' "$name" "$details"
  done
  if [[ "$others" != - ]]; then
    local project
    IFS=, read -ra projects <<< "$others"
    for project in "${projects[@]}"; do
      docker ps --no-trunc -a --filter "label=com.docker.compose.project=$project" --format '{{.ID}} {{.State}}' | sort
    done
  fi
}
before=$(protected) || die 'club-bot or club-caddy-1 missing, stopped, or inspect failed'
check_protected() {
  local after
  after=$(protected) || die 'protected container missing or stopped'
  [[ "$after" == "$before" ]] || die 'protected container ID or state changed'
}

# Read system pressure without Docker mutations. These floors are conservative
# stop conditions, not a promise that a 1 GiB VPS can run the application.
metrics() {
  local stage=$1 available swap_total swap_free swap_used disk_free load1 cpus sin sout events
  [[ -r /proc/meminfo && -r /proc/vmstat && -r /proc/loadavg ]] || die 'resource files unavailable'
  available=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo)
  read -r swap_total swap_free < <(awk '/^SwapTotal:/ {t=int($2/1024)} /^SwapFree:/ {f=int($2/1024)} END {print t, f}' /proc/meminfo)
  swap_used=$((swap_total-swap_free))
  read -r sin sout < <(awk '/^pswpin / {i=$2} /^pswpout / {o=$2} END {print i+0, o+0}' /proc/vmstat)
  disk_free=$(df -Pm "$docker_root" | awk 'NR==2 {print $4}')
  load1=$(awk '{print $1}' /proc/loadavg)
  cpus=$(nproc)
  echo "$stage: available=${available}MiB swap_used=${swap_used}MiB swap_io=${sin}/${sout} disk_free=${disk_free}MiB load=${load1}/${cpus}"
  [[ "$available" =~ ^[0-9]+$ && "$swap_total" =~ ^[0-9]+$ && "$disk_free" =~ ^[0-9]+$ ]] || die 'resource measurements unavailable'
  if [[ "$stage" == pre-start ]]; then
    (( available >= 350 && disk_free >= required_disk && (swap_total == 0 || swap_free >= 128) )) || die 'resource preflight failed'
  else
    (( available >= 150 && disk_free >= 1024 && (swap_total == 0 || swap_free >= 96) )) || die "resource pressure after $stage"
    (( sin - previous_sin <= 16384 && sout - previous_sout <= 16384 )) || die "swap thrashing after $stage"
  fi
  awk -v l="$load1" -v c="$cpus" 'BEGIN {exit !(c > 0 && l <= c*2.5)}' || die "excess load after $stage"
  previous_sin=$sin previous_sout=$sout
  if [[ "$stage" != pre-start ]]; then
    events=$(docker events --since "$start_epoch" --until "$(date +%s)" --filter type=container --filter event=oom --format '{{.Actor.Attributes.name}}') || die 'Docker OOM events unavailable'
    [[ -z "$events" ]] || die "Docker OOM event after $stage"
  fi
  check_protected
}
docker_root=$(docker info --format '{{.DockerRootDir}}') || die 'Docker unavailable'
[[ -d "$docker_root" ]] || die 'Docker root unavailable'
archive_mib=$(du -m "$release_dir/afisha-release.tgz" | awk '{print $1}')
# Archive, unpacked layers, empty DB/uploads allowance and a reserve on the
# filesystem that actually holds Docker images/volumes.
required_disk=$((archive_mib*3 + 512 + 128 + 1024))
previous_sin=0 previous_sout=0
start_epoch=$(date +%s)
metrics pre-start
(( STAGING_PORT >= 1 && STAGING_PORT <= 65535 )) || die 'invalid staging port'
[[ -z $(ss -H -ltn "sport = :$STAGING_PORT") ]] || die "port $STAGING_PORT occupied"
python3 - "$STAGING_INTERNAL_SUBNET" "$STAGING_DYNAMIC_RANGE" "$STAGING_NGINX_IP" <<'PY'
import ipaddress, json, subprocess, sys
subnet = ipaddress.ip_network(sys.argv[1], strict=True)
dynamic = ipaddress.ip_network(sys.argv[2], strict=True)
gateway = ipaddress.ip_address(sys.argv[3])
assert dynamic.subnet_of(subnet) and gateway in subnet and gateway not in dynamic
ids = subprocess.check_output(['docker', 'network', 'ls', '-q'], text=True).split()
if ids:
    for net in json.loads(subprocess.check_output(['docker', 'network', 'inspect', *ids], text=True)):
        for cfg in (net.get('IPAM') or {}).get('Config') or []:
            if cfg.get('Subnet') and ipaddress.ip_network(cfg['Subnet']).overlaps(subnet):
                sys.exit(f"subnet overlaps {net['Name']}")
PY
check_protected
(cd "$release_dir" && sha256sum -c afisha-release.tgz.sha256 >/dev/null) || die 'invalid archive SHA256'
check_protected

# Only from here can this run own staging containers. The EXIT handler is
# installed immediately before the first start and disabled on success.
started=0 success=0
on_exit() {
  local rc=$1
  if (( started == 1 && success == 0 )); then
    C stop migrate nginx public backend db >/dev/null 2>&1 || echo 'staging stop failed; inspect manually' >&2
    echo 'bootstrap failed: only staging services stopped; images/volumes/data retained' >&2
  fi
  rmdir "$lock_dir" 2>/dev/null || true
  exit "$rc"
}
trap 'on_exit $?' EXIT
docker load -i <(gzip -dc "$release_dir/afisha-release.tgz") >/dev/null || die 'docker load failed'
check_protected
for image in backend public nginx; do docker image inspect "afisha-staging/$image:$sha" >/dev/null || die "missing $image image"; done
metrics images-loaded

started=1
healthy() {
  local service=$1 cid status
  cid=$(C ps -q "$service")
  [[ -n "$cid" ]] || die "$service container missing"
  for _ in $(seq 1 60); do
    status=$(docker inspect --type container --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.OOMKilled}}' "$cid") || die "$service inspect failed"
    [[ "$status" != *' true' ]] || die "$service OOM killed"
    [[ "$status" == 'running healthy false' ]] && return 0
    [[ "$status" == 'running none false' ]] && die "$service has no healthcheck"
    [[ "$status" == exited* || "$status" == dead* ]] && die "$service stopped: $status"
    sleep 2
  done
  die "$service health timeout"
}
start_service() {
  local service=$1
  C up -d --no-deps "$service" || die "$service start failed"
  healthy "$service"
  metrics "after-$service"
}
start_service db
C exec -T db pg_isready -U afisha -d afisha_staging >/dev/null || die 'PostgreSQL not ready'
tables=$(C exec -T db psql -U afisha -d afisha_staging -tAc "select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='public' and c.relkind in ('r','p','v','m','S','f')") || die 'DB query failed'
[[ "$tables" =~ ^[[:space:]]*0[[:space:]]*$ ]] || die 'database is not empty'
C up -d --no-deps migrate || die 'migrate start failed'
cid=$(C ps -a -q migrate) || die 'migrate container lookup failed'
[[ -n "$cid" ]] || die 'migrate container missing'
wait_code=$(timeout 180 docker wait "$cid") || die 'migrate timeout or docker wait failed'
state=$(docker inspect --type container --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$cid") || die 'migrate inspect failed'
[[ "$wait_code" == 0 && "$state" == 'exited 0 false' ]] || die "migrate failed: $state"
metrics after-migrate
head_rev=$(docker run --rm --entrypoint alembic "afisha-staging/backend:$sha" heads | awk '{print $1}') || die 'Alembic head unavailable'
applied=$(C exec -T db psql -U afisha -d afisha_staging -tAc 'select version_num from alembic_version' | tr -d '[:space:]') || die 'Alembic revision query failed'
[[ -n "$head_rev" && "$applied" == "$head_rev" ]] || die 'Alembic head mismatch'
for service in backend public nginx; do start_service "$service"; done
GATE_USER="$gate_user" GATE_PASS="$gate_password" bash "$(dirname "$0")/deploy-smoke.sh" || die 'staging smoke failed'
metrics after-smoke
success=1
rmdir "$lock_dir"
trap - EXIT
echo "staging bootstrap passed: $sha; services remain running"
