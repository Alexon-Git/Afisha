#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
script="$root/staging/scripts/bootstrap-release.sh"
tmp=$(mktemp -d)
sha=$(openssl rand -hex 20)
release_dir="/tmp/afisha-staging-$sha"
trap 'rm -rf "$tmp" "$release_dir"' EXIT  # only resources made by this test
mkdir -p "$tmp/bin" "$tmp/srv/secrets" "$tmp/dockerroot" "$tmp/proc" "$release_dir"
printf 'fake image archive\n' | gzip > "$release_dir/afisha-release.tgz"
python3 - "$release_dir" <<'PY'
from pathlib import Path
import hashlib, sys
p=Path(sys.argv[1])/'afisha-release.tgz'
(p.parent/'afisha-release.tgz.sha256').write_text(hashlib.sha256(p.read_bytes()).hexdigest()+'  afisha-release.tgz\n')
PY
printf 'COMPOSE_PROJECT_NAME=afisha-staging\nSTAGING_BIND=127.0.0.1\nSTAGING_PORT=18080\nSTAGING_INTERNAL_SUBNET=172.30.211.0/28\nSTAGING_DYNAMIC_RANGE=172.30.211.8/29\nSTAGING_NGINX_IP=172.30.211.2\nBACKEND_IMAGE=afisha-staging/backend:%s\nPUBLIC_IMAGE=afisha-staging/public:%s\nNGINX_IMAGE=afisha-staging/nginx:%s\n' "$sha" "$sha" "$sha" > "$tmp/srv/.env.staging"
chmod 600 "$tmp/srv/.env.staging"
printf 'ci:hash\n' > "$tmp/srv/secrets/staging.htpasswd"; chmod 644 "$tmp/srv/secrets/staging.htpasswd"
printf 'services: {}\n' > "$tmp/srv/docker-compose.staging.yml"
printf 'MemAvailable: 614400 kB\nSwapTotal: 524288 kB\nSwapFree: 409600 kB\n' > "$tmp/proc/meminfo"
printf 'pswpin 0\npswpout 0\n' > "$tmp/proc/vmstat"
printf '0.1 0 0 1/1 1\n' > "$tmp/proc/loadavg"
printf 'Filesystem 1M-blocks Used Available Capacity Mounted\n/dev/test 5000 100 4900 2%% /\n' > "$tmp/proc/disk"
sed -e "s|/proc/meminfo|$tmp/proc/meminfo|g" -e "s|/proc/vmstat|$tmp/proc/vmstat|g" \
    -e "s|/proc/loadavg|$tmp/proc/loadavg|g" -e "s|df -Pm \"\$docker_root\"|cat $tmp/proc/disk|g" \
    -e "s|\"\$(dirname \"\$0\")/deploy-smoke.sh\"|$tmp/bin/deploy-smoke.sh|g" "$script" > "$tmp/wrapped"
chmod +x "$tmp/wrapped"
cat > "$tmp/bin/docker" <<'PY'
#!/usr/bin/env python3
import os, pathlib, sys, json
s=pathlib.Path(os.environ['FAKE_STATE']); args=sys.argv[1:]
def get(k, default=''):
 p=s/k
 return p.read_text().strip() if p.exists() else default
def out(x): print(x); return 0
def mark(x): (s/'log').open('a').write(x+'\n')
mark('docker '+' '.join(args))
if args[:1]==['info']: sys.exit(out(os.environ['FAKE_DOCKER_ROOT']))
if args[:2]==['ps','-aq']:
 sys.exit(out('existing-id') if get('existing')=='1' else 0)
if args[:2]==['network','ls']:
 if get('network_fail')=='1': sys.exit(1)
 sys.exit(out('network-id') if get('subnet')=='1' else 0)
if args[:2]==['network','inspect']:
 sys.exit(out(json.dumps([{'Name':'conflict','IPAM':{'Config':[{'Subnet':'172.30.211.0/28'}]}}])) if get('subnet')=='1' else 0)
if args[:2]==['image','inspect']:
 sys.exit(1 if get('missing_image')=='1' else 0)
if args[:1]==['events']:
 sys.exit(out('club-bot') if get('oom_event')=='1' else 0)
if args[:1]==['load']:
 sys.exit(1 if get('load_fail')=='1' else 0)
if args[:1]==['run']:
 sys.exit(out(get('head','0009')+' (head)'))
if args[:1]==['wait']:
 sys.exit(out(get('migrate_exit','0')))
if args[:1]==['inspect']:
 name=args[-1]; stage=int(get('stage','0'))
 if name in ('club-bot','club-caddy-1'):
  if get('inspect_fail')==name: sys.exit(1)
  if get('missing_'+name)=='1': sys.exit(1)
  status='exited' if get('stopped_'+name)=='1' else 'running'
  ident=('b' if name=='club-bot' else 'c')*64
  if get('replace_'+name)=='1' and stage>=1: ident='d'*64
  sys.exit(out(ident+' '+status))
 if name=='migrate-id': sys.exit(out('exited '+get('migrate_exit','0')+' false'))
 service=name.removesuffix('-id')
 if get('health_fail')==service: sys.exit(out('exited unhealthy false'))
 sys.exit(out('running healthy false'))
if args[:1]==['compose']:
 a=args[1:]
 while a and a[0] not in ('config','up','ps','exec','stop'): a=a[1:]
 if not a: sys.exit(1)
 cmd=a[0]; mark('compose '+' '.join(a))
 if cmd=='config': sys.exit(1 if get('config_fail')=='1' else 0)
 if cmd=='ps':
  if '-q' in a: sys.exit(out(a[-1]+'-id'))
  sys.exit(0)
 if cmd=='up':
  service=a[-1]; (s/'stage').write_text(str(int(get('stage','0'))+1))
  if get('post_start_pressure')=='1' and service=='db':
   pathlib.Path(os.environ['FAKE_PROC_MEM']).write_text('MemAvailable: 102400 kB\nSwapTotal: 524288 kB\nSwapFree: 409600 kB\n')
  if get('post_start_disk')=='1' and service=='db':
   pathlib.Path(os.environ['FAKE_PROC_DISK']).write_text('Filesystem 1M-blocks Used Available Capacity Mounted\n/dev/test 5000 4900 100 98% /\n')
  if get('swap_thrashing')=='1' and service=='db':
   pathlib.Path(os.environ['FAKE_PROC_VM']).write_text('pswpin 20000\npswpout 20000\n')
  sys.exit(1 if get('up_fail')==service else 0)
 if cmd=='exec':
  if 'pg_isready' in a: sys.exit(1 if get('pg_fail')=='1' else 0)
  if 'psql' in a:
   if get('psql_fail')=='1': sys.exit(1)
   sql=a[-1]
   sys.exit(out(get('tables','0') if 'pg_class' in sql else get('applied','0009')))
 if cmd=='stop': sys.exit(0)
sys.exit(1)
PY
cat > "$tmp/bin/sha256sum" <<'PY'
#!/usr/bin/env python3
import hashlib, pathlib, sys
assert sys.argv[1]=='-c'
for line in pathlib.Path(sys.argv[2]).read_text().splitlines():
 digest, filename=line.split('  ',1)
 if hashlib.sha256(pathlib.Path(filename).read_bytes()).hexdigest()!=digest: sys.exit(1)
sys.exit(0)
PY
cat > "$tmp/bin/ss" <<'SH'
#!/bin/sh
[ "$(cat "$FAKE_STATE/port" 2>/dev/null)" = 1 ] && printf 'LISTEN\n'
exit 0
SH
cat > "$tmp/bin/du" <<'SH'
#!/bin/sh
printf '1\t%s\n' "$2"
SH
cat > "$tmp/bin/nproc" <<'SH'
#!/bin/sh
printf '1\n'
SH
cat > "$tmp/bin/timeout" <<'SH'
#!/bin/sh
[ "$(cat "$FAKE_STATE/wait_timeout" 2>/dev/null)" = 1 ] && exit 124
shift; "$@"
SH
cat > "$tmp/bin/deploy-smoke.sh" <<'SH'
#!/bin/sh
[ "$(cat "$FAKE_STATE/smoke_fail" 2>/dev/null)" != 1 ]
SH
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH" FAKE_STATE="$tmp/state" FAKE_DOCKER_ROOT="$tmp/dockerroot"
export FAKE_PROC_MEM="$tmp/proc/meminfo" FAKE_PROC_VM="$tmp/proc/vmstat" FAKE_PROC_DISK="$tmp/proc/disk"
mkdir -p "$FAKE_STATE"
passed=0
reset() {
 rm -f "$FAKE_STATE"/*
 printf '0\n' > "$FAKE_STATE/stage"
 printf '0\n' > "$FAKE_STATE/log"
 printf 'MemAvailable: 614400 kB\nSwapTotal: 524288 kB\nSwapFree: 409600 kB\n' > "$tmp/proc/meminfo"
 printf 'pswpin 0\npswpout 0\n' > "$tmp/proc/vmstat"
 printf 'Filesystem 1M-blocks Used Available Capacity Mounted\n/dev/test 5000 100 4900 2%% /\n' > "$tmp/proc/disk"
 python3 - "$release_dir" <<'PY'
from pathlib import Path
import hashlib, sys
p=Path(sys.argv[1])/'afisha-release.tgz'
(p.parent/'afisha-release.tgz.sha256').write_text(hashlib.sha256(p.read_bytes()).hexdigest()+'  afisha-release.tgz\n')
PY
}
run() {
 local rc=0
 printf 'test-gate-password\n' | bash "$tmp/wrapped" "$sha" "$tmp/srv" "$release_dir" gate-user - > "$tmp/out" 2> "$tmp/err" || rc=$?
 return "$rc"
}
check() { grep -Fq -- "$1" "$2" || { echo "FAIL: missing '$1' in $2" >&2; cat "$2" >&2; exit 1; }; }
absent() { if grep -Fq -- "$1" "$2"; then echo "FAIL: unexpected '$1' in $2" >&2; exit 1; fi; }
positive() {
 local label=$1; reset
 run || {
   echo "FAIL: $label should succeed" >&2
   cat "$tmp/out" "$tmp/err" "$FAKE_STATE/log" >&2
   printf 'test-gate-password\n' | bash -x "$tmp/wrapped" "$sha" "$tmp/srv" "$release_dir" gate-user - > "$tmp/trace-out" 2> "$tmp/trace-err" || true
   tail -80 "$tmp/trace-err" >&2
   exit 1
 }
 check 'staging bootstrap passed' "$tmp/out"
 absent 'compose stop' "$FAKE_STATE/log"
 check 'compose up -d --no-deps nginx' "$FAKE_STATE/log"
 passed=$((passed+1))
}
negative() {
 local label=$1 marker=$2 cleanup=$3
 if run; then echo "FAIL: $label should fail" >&2; exit 1; fi
 check "$marker" "$tmp/err"
 if [ "$cleanup" = yes ]; then check 'compose stop migrate nginx public backend db' "$FAKE_STATE/log"
 else absent 'compose stop' "$FAKE_STATE/log"; fi
 passed=$((passed+1))
}
positive 'healthy first install'
reset; printf '1\n' > "$FAKE_STATE/existing"; negative 'existing staging' 'already exists' no; absent 'docker load' "$FAKE_STATE/log"
reset; sed -i.bak 's/MemAvailable: 614400/MemAvailable: 102400/' "$tmp/proc/meminfo"; negative 'low memory' 'resource preflight failed' no
reset; sed -i.bak 's/4900/100/' "$tmp/proc/disk"; negative 'low disk' 'resource preflight failed' no
reset; sed -i.bak 's/SwapFree: 409600/SwapFree: 20480/' "$tmp/proc/meminfo"; negative 'swap shortage' 'resource preflight failed' no
reset; printf '3.5 0 0 1/1 1\n' > "$tmp/proc/loadavg"; negative 'high load' 'excess load' no; printf '0.1 0 0 1/1 1\n' > "$tmp/proc/loadavg"
reset; printf 'deadbeef  afisha-release.tgz\n' > "$release_dir/afisha-release.tgz.sha256"; negative 'bad checksum' 'invalid archive SHA256' no; absent 'docker load' "$FAKE_STATE/log"
reset; printf '1\n' > "$FAKE_STATE/subnet"; negative 'subnet overlap' 'subnet overlaps' no; absent 'docker load' "$FAKE_STATE/log"
reset; printf '1\n' > "$FAKE_STATE/port"; negative 'busy port' 'occupied' no
for name in club-bot club-caddy-1; do
 reset; printf '1\n' > "$FAKE_STATE/missing_$name"; negative "missing $name" 'missing, stopped' no
 reset; printf '1\n' > "$FAKE_STATE/stopped_$name"; negative "stopped $name" 'missing, stopped' no
done
reset; printf '1\n' > "$FAKE_STATE/replace_club-bot"; negative 'replaced protected container' 'protected container ID or state changed' yes
reset; printf '1\n' > "$FAKE_STATE/load_fail"; negative 'docker load failure' 'docker load failed' no
reset; printf '1\n' > "$FAKE_STATE/pg_fail"; negative 'PostgreSQL unavailable' 'PostgreSQL not ready' yes
reset; printf '1\n' > "$FAKE_STATE/tables"; negative 'nonempty DB' 'database is not empty' yes
reset; printf '1\n' > "$FAKE_STATE/migrate_exit"; negative 'migration exit 1' 'migrate failed' yes; absent 'compose up -d --no-deps backend' "$FAKE_STATE/log"
reset; printf 'bad-revision\n' > "$FAKE_STATE/applied"; negative 'revision mismatch' 'Alembic head mismatch' yes
reset; printf 'backend\n' > "$FAKE_STATE/up_fail"; negative 'backend start' 'backend start failed' yes
reset; printf 'public\n' > "$FAKE_STATE/up_fail"; negative 'public start' 'public start failed' yes
reset; printf '1\n' > "$FAKE_STATE/smoke_fail"; negative 'smoke' 'staging smoke failed' yes
reset; printf '1\n' > "$FAKE_STATE/psql_fail"; negative 'psql' 'DB query failed' yes
reset; printf '1\n' > "$FAKE_STATE/missing_image"; negative 'missing image' 'missing backend image' no
reset; printf '1\n' > "$FAKE_STATE/config_fail"; negative 'bad config' 'invalid Compose configuration' no
reset; mkdir "$tmp/srv/.bootstrap.lock"; negative 'stale/concurrent bootstrap lock' 'another bootstrap is active' no; rmdir "$tmp/srv/.bootstrap.lock"
reset; printf '1\n' > "$FAKE_STATE/network_fail"; negative 'network inspection failure' 'network' no
reset; printf '1\n' > "$FAKE_STATE/post_start_pressure"; negative 'memory pressure after DB' 'resource pressure after after-db' yes
reset; printf '1\n' > "$FAKE_STATE/post_start_disk"; negative 'disk pressure after DB' 'resource pressure after after-db' yes
reset; printf '1\n' > "$FAKE_STATE/swap_thrashing"; negative 'swap I/O pressure after DB' 'swap thrashing after after-db' yes
reset; printf '1\n' > "$FAKE_STATE/oom_event"; negative 'Docker OOM event' 'Docker OOM event' no
reset; printf 'club-bot\n' > "$FAKE_STATE/inspect_fail"; negative 'Docker inspect failure' 'missing, stopped' no
reset; printf '1\n' > "$FAKE_STATE/wait_timeout"; negative 'migrate timeout' 'migrate timeout' yes
reset; printf 'nginx\n' > "$FAKE_STATE/up_fail"; negative 'Nginx start' 'nginx start failed' yes
printf '%s bootstrap scenarios passed\n' "$passed"
