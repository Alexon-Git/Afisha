#!/usr/bin/env bash
set -euo pipefail
# Exercises bootstrap-release.sh against throwaway stubs. No Docker daemon and no
# network are required: docker, the checksum tool and the resource files are shadowed,
# and the script's /proc reads are redirected at a copy of the script.
root=$(cd "$(dirname "$0")/../.." && pwd)
script=$root/staging/scripts/bootstrap-release.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp" /tmp/afisha-staging-*' EXIT
mkdir -p "$tmp/bin" "$tmp/proc" "$tmp/srv/secrets" "$tmp/state"
export PATH="$tmp/bin:$PATH"

sha=0123456789abcdef0123456789abcdef01234567
pass=0; fail=0

assert_contains() {
  if grep -Fq -- "$1" "$2"; then
    pass=$((pass + 1))
  else
    printf 'FAIL: expected "%s" in %s\n' "$1" "$2" >&2
    fail=$((fail + 1))
  fi
}

assert_absent() {
  if grep -Fq -- "$1" "$2"; then
    printf 'FAIL: unexpected "%s" in %s\n' "$1" "$2" >&2
    fail=$((fail + 1))
  else
    pass=$((pass + 1))
  fi
}

cat > "$tmp/bin/sha256sum" <<'EOF'
#!/bin/sh
exit 0
EOF
cat > "$tmp/bin/ss" <<'EOF'
#!/bin/sh
exit 0
EOF
cat > "$tmp/bin/nproc" <<'EOF'
#!/bin/sh
echo 1
EOF
cat > "$tmp/bin/python3" <<'EOF'
#!/bin/sh
exit 0
EOF
cat > "$tmp/bin/cmp" <<'EOF'
#!/bin/sh
# Real cmp: compare two files. Files are arguments after any flags.
while [ $# -gt 0 ]; do
  case "$1" in
    -s) shift ;;  # silent mode
    -*) shift ;;
    *) break ;;
  esac
done
if [ $# -lt 2 ]; then exit 1; fi
cmp_real "$1" "$2"
EOF
# macOS cmp is at /usr/bin/cmp, Linux at /bin/cmp. Use basename for portability.
sed -i.bak 's/cmp_real/\/usr\/bin\/cmp/g; s/\/usr\/bin\/cmp/$(command -v cmp)/g' "$tmp/bin/cmp" 2>/dev/null || true
# Actually, simpler: inline the real cmp check.
cat > "$tmp/bin/cmp" <<'EOF'
#!/bin/sh
# Compare two files byte-for-byte. If they differ, exit 1; if same, exit 0.
silent=false
while [ $# -gt 0 ]; do
  case "$1" in
    -s) silent=true; shift ;;
    -*) shift ;;
    *) break ;;
  esac
done
[ $# -eq 2 ] || exit 1
if [ ! -f "$1" ] || [ ! -f "$2" ]; then exit 1; fi
# Use od to dump hex and compare.
f1_hash=$(od -An -tx1 < "$1" | tr -d ' \n')
f2_hash=$(od -An -tx1 < "$2" | tr -d ' \n')
if [ "$f1_hash" = "$f2_hash" ]; then
  exit 0
else
  [ "$silent" = true ] || echo "files differ"
  exit 1
fi
EOF
# State files (written by the test, read by the stubs): tables, applied, head,
# migrate-state, up-rc, existing-project, oom, other-ps.
cat > "$tmp/bin/docker" <<EOF
#!/bin/sh
printf '%s\n' "\$*" >> "$tmp/docker.log"
case "\$1" in
  image) exit 0 ;;
  events) cat "$tmp/state/oom" 2>/dev/null; exit 0 ;;
  run) cat "$tmp/state/head"; exit 0 ;;
  ps)
    case " \$* " in
      *"project=club-bot"*) cat "$tmp/state/other-ps" 2>/dev/null; exit 0 ;;
      *"project=afisha-staging"*) cat "$tmp/state/existing-project" 2>/dev/null; exit 0 ;;
    esac
    exit 0 ;;
  compose) shift; exec "$tmp/bin/compose" "\$@" ;;
esac
exit 0
EOF
cat > "$tmp/bin/compose" <<EOF
#!/bin/sh
printf '%s\n' "compose \$*" >> "$tmp/docker.log"
case " \$* " in
  *" config -q "*) exit 0 ;;
  *" exec -T db pg_isready"*) exit 0 ;;
  *" exec -T db psql"*)
      case " \$* " in
        *information_schema*) cat "$tmp/state/tables"; exit 0 ;;
      esac
      cat "$tmp/state/applied"; exit 0 ;;
  *" ps -a "*) cat "$tmp/state/migrate-state"; exit 0 ;;
  *" up -d "*) rc=\$(cat "$tmp/state/up-rc"); exit "\$rc" ;;
  *" stop "*) exit 0 ;;
esac
exit 0
EOF
chmod +x "$tmp/bin/"*

write_resources() { # available_mib swap_used_mib disk_free_mib load
  awk -v a="$1" 'BEGIN { printf "MemAvailable: %d kB\n", a*1024 }' > "$tmp/proc/meminfo"
  awk -v s="$2" 'BEGIN { printf "SwapTotal: 524288 kB\nSwapFree: %d kB\n", (512-s)*1024 }' >> "$tmp/proc/meminfo"
  # df -Pm output: columns are Filesystem 1M-blocks Used Available Capacity Mounted
  printf 'Filesystem 1M-blocks Used Available Capacity Mounted\n/ %d 1 %d 1%% /\n' \
    $((($3+1)*1024)) "$3" > "$tmp/proc/disk"
  printf '%s 0 0 1/1 1\n' "$4" > "$tmp/proc/loadavg"
}

# Redirect the script's host reads at the stubs, leaving logic untouched.
sed -e "s|/proc/meminfo|$tmp/proc/meminfo|g" -e "s|/proc/loadavg|$tmp/proc/loadavg|g" \
    -e "s|df -Pm /|cat $tmp/proc/disk|" \
    -e "s|\"\$(dirname \"\$0\")/deploy-smoke.sh\"|$tmp/bin/deploy-smoke.sh|" "$script" > "$tmp/wrapped"
chmod +x "$tmp/wrapped"

reset_state() {
  printf '0\n' > "$tmp/state/tables"
  printf '0009\n' > "$tmp/state/applied"
  printf '0009\n' > "$tmp/state/head"
  printf 'migrate exited\n' > "$tmp/state/migrate-state"
  printf '0\n' > "$tmp/state/up-rc"
  : > "$tmp/state/oom"
  : > "$tmp/state/other-ps"
  rm -f "$tmp/state/existing-project"
  : > "$tmp/docker.log"
  # Restore default docker/compose stubs in case they were modified.
  cat > "$tmp/bin/docker" <<EOF
#!/bin/sh
printf '%s\n' "\$*" >> "$tmp/docker.log"
case "\$1" in
  image) exit 0 ;;
  events) cat "$tmp/state/oom" 2>/dev/null; exit 0 ;;
  run) cat "$tmp/state/head"; exit 0 ;;
  ps)
    case " \$* " in
      *"project=club-bot"*) cat "$tmp/state/other-ps" 2>/dev/null; exit 0 ;;
      *"project=afisha-staging"*) cat "$tmp/state/existing-project" 2>/dev/null; exit 0 ;;
    esac
    exit 0 ;;
  compose) shift; exec "$tmp/bin/compose" "\$@" ;;
esac
exit 0
EOF
  cat > "$tmp/bin/compose" <<EOF
#!/bin/sh
printf '%s\n' "compose \$*" >> "$tmp/docker.log"
case " \$* " in
  *" config -q "*) exit 0 ;;
  *" exec -T db pg_isready"*) exit 0 ;;
  *" exec -T db psql"*)
      case " \$* " in
        *information_schema*) cat "$tmp/state/tables"; exit 0 ;;
      esac
      cat "$tmp/state/applied"; exit 0 ;;
  *" ps -a "*) cat "$tmp/state/migrate-state"; exit 0 ;;
  *" up -d "*) rc=\$(cat "$tmp/state/up-rc"); exit "\$rc" ;;
  *" stop "*) exit 0 ;;
esac
exit 0
EOF
  chmod +x "$tmp/bin/docker" "$tmp/bin/compose"
}

run_bootstrap() {
  local rc=0
  # Use the exact release_dir path that bootstrap expects.
  release_dir="/tmp/afisha-staging-$sha"
  mkdir -p "$release_dir"
  touch "$release_dir/afisha-release.tgz.sha256"
  printf '%s\n' gate-secret | bash "$tmp/wrapped" "$sha" "$tmp/srv" "$release_dir" gate-user club-bot \
    >"$tmp/out" 2>"$tmp/err" || rc=$?
  return "$rc"
}

printf 'COMPOSE_PROJECT_NAME=afisha-staging\nSTAGING_BIND=127.0.0.1\nSTAGING_PORT=18080\nSTAGING_INTERNAL_SUBNET=172.30.211.0/28\nSTAGING_NGINX_IP=172.30.211.2\nBACKEND_IMAGE=afisha-staging/backend:%s\nPUBLIC_IMAGE=afisha-staging/public:%s\nNGINX_IMAGE=afisha-staging/nginx:%s\n' \
  "$sha" "$sha" "$sha" > "$tmp/srv/.env.staging"
chmod 600 "$tmp/srv/.env.staging"
printf 'ci:hash\n' > "$tmp/srv/secrets/staging.htpasswd"
chmod 644 "$tmp/srv/secrets/staging.htpasswd"
printf 'services: {}\n' > "$tmp/srv/docker-compose.staging.yml"
printf '#!/bin/sh\necho smoke-ok\n' > "$tmp/bin/deploy-smoke.sh"
chmod +x "$tmp/bin/deploy-smoke.sh"

# 1. Healthy host, empty database: every stage runs and bootstrap reports success.
reset_state
write_resources 500 200 3000 0.2
if run_bootstrap; then
  assert_contains "staging bootstrap passed" "$tmp/out"
  assert_contains "pre-start: available=500MiB" "$tmp/out"
  assert_contains "up -d --no-deps db" "$tmp/docker.log"
  assert_contains "up -d --no-deps nginx" "$tmp/docker.log"
else
  printf 'FAIL: scenario 1 (success path) returned non-zero\n' >&2
  fail=$((fail + 1))
fi

# 2. Low available memory: stop before any compose up.
reset_state
write_resources 300 200 3000 0.2
if run_bootstrap; then
  printf 'FAIL: scenario 2 (low memory) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "resource floor not met" "$tmp/err"
  assert_absent "up -d" "$tmp/docker.log"
fi

# 3. Swap already too full: stop before Docker.
reset_state
write_resources 500 400 3000 0.2
if run_bootstrap; then
  printf 'FAIL: scenario 3 (high swap) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "resource floor not met" "$tmp/err"
fi

# 4. Disk too low: stop before Docker.
reset_state
write_resources 500 200 1000 0.2
if run_bootstrap; then
  printf 'FAIL: scenario 4 (low disk) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "resource floor not met" "$tmp/err"
fi

# 5. A database that already has tables is refused and the stack is stopped.
reset_state
write_resources 500 200 3000 0.2
printf '3\n' > "$tmp/state/tables"
if run_bootstrap; then
  printf 'FAIL: scenario 5 (non-empty DB) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "database is not empty" "$tmp/err"
  assert_contains " stop " "$tmp/docker.log"
fi

# 6. An existing staging project is refused outright.
reset_state
write_resources 500 200 3000 0.2
printf 'abc123\n' > "$tmp/state/existing-project"
if run_bootstrap; then
  printf 'FAIL: scenario 6 (existing project) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "already exists" "$tmp/err"
fi

# 7. The other project's container set changes mid-run: bootstrap stops.
reset_state
write_resources 500 200 3000 0.2
printf 'cafebabe Up\n' > "$tmp/state/other-ps"
# After db stage, other-ps changes.
cat > "$tmp/bin/compose" <<EOF
#!/bin/sh
printf '%s\n' "compose \$*" >> "$tmp/docker.log"
case " \$* " in
  *" up -d --no-deps db "*) printf 'deadbeef Up\n' > "$tmp/state/other-ps"; exit 0 ;;
  *" config -q "*|*" exec -T db pg_isready "*|*" stop "*) exit 0 ;;
  *" exec -T db psql"*)
      case " \$* " in
        *information_schema*) cat "$tmp/state/tables"; exit 0 ;;
      esac
      cat "$tmp/state/applied"; exit 0 ;;
  *" ps -a "*) cat "$tmp/state/migrate-state"; exit 0 ;;
esac
exit 0
EOF
if run_bootstrap; then
  printf 'FAIL: scenario 7 (other project change) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "other project changed state" "$tmp/err"
  assert_contains " stop " "$tmp/docker.log"
fi

# 8. Migration head mismatch: image has revision that differs from applied.
reset_state
write_resources 500 200 3000 0.2
printf '00aa\n' > "$tmp/state/applied"   # applied revision
printf '00bb\n' > "$tmp/state/head"      # image has different head
if run_bootstrap; then
  printf 'FAIL: scenario 8 (migration mismatch) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "migration head mismatch" "$tmp/err"
  assert_contains " stop " "$tmp/docker.log"
fi

# 9. Smoke test fails: bootstrap stops but DB is left for inspection.
reset_state
write_resources 500 200 3000 0.2
printf '#!/bin/sh\nexit 1\n' > "$tmp/bin/deploy-smoke.sh"
chmod +x "$tmp/bin/deploy-smoke.sh"
if run_bootstrap; then
  printf 'FAIL: scenario 9 (smoke failure) succeeded unexpectedly\n' >&2
  fail=$((fail + 1))
else
  pass=$((pass + 1))
  assert_contains "bootstrap failed" "$tmp/err"
  assert_contains " stop " "$tmp/docker.log"
fi

# Restore working smoke for remaining tests.
printf '#!/bin/sh\necho smoke-ok\n' > "$tmp/bin/deploy-smoke.sh"
chmod +x "$tmp/bin/deploy-smoke.sh"

echo "bootstrap tests: $pass passed, $fail failed"
[ "$fail" = 0 ]
