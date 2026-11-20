#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
workspace=$(mktemp -d)
suffix=$(openssl rand -hex 6)
project="haku-smoke-$suffix"
restored="$project-restore"
v1_container="$project-v1"
proxy_pid=
export HAKU_IMAGE="haku-compose-smoke:$suffix"
original_image=$HAKU_IMAGE
upgrade_image="$original_image-upgrade"
export HAKU_BIND_ADDRESS=127.0.0.1 HAKU_HOST_PORT=0 HAKU_FIXTURE=1 HAKU_TRUSTED_PROXIES=

compose() {
  docker compose --env-file /dev/null -p "$project" -f "$workspace/compose.yaml" "$@"
}

restore_compose() {
  HAKU_IMAGE="$original_image" HAKU_ORIGIN=https://haku-recovery.test \
    docker compose --env-file /dev/null -p "$restored" -f "$workspace/compose.yaml" "$@"
}

refresh_upstream() {
  app_address=$(compose port haku 8080)
  [[ $app_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ ]]
  printf '%s\n' "${app_address##*:}" > "$workspace/upstream-port"
}

cleanup() {
  if (( $? != 0 )); then
    compose ps -a || true
    restore_compose ps -a || true
    compose logs --no-color db migrate || true
    cat "$workspace/proxy.log" 2>/dev/null || true
  fi
  if [[ -n $proxy_pid ]]; then
    kill "$proxy_pid" 2>/dev/null || true
    wait "$proxy_pid" 2>/dev/null || true
  fi
  docker rm -f "$v1_container" >/dev/null 2>&1 || true
  compose down -v >/dev/null 2>&1 || true
  restore_compose down -v >/dev/null 2>&1 || true
  docker image rm "$upgrade_image" "$original_image" >/dev/null 2>&1 || true
  rm -rf -- "$workspace"
}
trap cleanup EXIT

cp compose.yaml "$workspace/"
install -d -m 0700 "$workspace/deploy/secrets"
cp -R deploy/postgres-init "$workspace/deploy/"
(
  umask 022
  openssl rand -hex 32 > "$workspace/deploy/secrets/db-bootstrap-password"
  openssl rand -hex 32 > "$workspace/deploy/secrets/db-app-password"
  openssl rand -base64 32 > "$workspace/deploy/secrets/haku-encryption-key"
)
cp "$workspace/deploy/secrets/db-app-password" "$workspace/correct-password"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuComposeSmoke \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null

echo 'Build the Haku image and start a disposable TLS proxy for the host port.'
docker build --tag "$HAKU_IMAGE" .
touch "$workspace/upstream-port"
node deploy/smoke-proxy.mjs "$workspace" > "$workspace/proxy.log" 2>&1 &
proxy_pid=$!
for attempt in {1..50}; do
  [[ ! -s $workspace/tls-port ]] || break
  kill -0 "$proxy_pid"
  sleep 0.1
done
test -s "$workspace/tls-port"
export HAKU_ORIGIN="https://127.0.0.1:$(cat "$workspace/tls-port")"
export NODE_EXTRA_CA_CERTS="$workspace/tls.crt" HAKU_SMOKE_STATE="$workspace/smoke-state.json"

echo 'Verify a failed migration prevents Haku from starting.'
compose config --quiet
compose up -d --wait --wait-timeout 90 db
printf '%s\n' incorrect > "$workspace/deploy/secrets/db-app-password"
if compose up -d haku; then
  echo 'Expected migration failure.' >&2
  exit 1
fi
if compose ps --status running --services | grep -qx haku; then
  echo 'Haku started after a failed migration.' >&2
  exit 1
fi
cat "$workspace/correct-password" > "$workspace/deploy/secrets/db-app-password"
compose rm -f haku migrate
compose up -d --wait --wait-timeout 90
refresh_upstream

db_sql() {
  local target=$1 query=$2
  "$target" exec -T db bash -ceu '
    export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
    exec psql -X -h 127.0.0.1 -U haku_bootstrap -d haku -At -v ON_ERROR_STOP=1 -c "$1"
  ' _ "$query"
}

echo 'Verify isolation, the application role, Studio publication, and authenticated WSS.'
app_id=$(compose ps -q haku)
db_id=$(compose ps -q db)
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$app_id" "$db_id")" = "$(printf '1\n0')"
test "$(docker inspect -f '{{len .NetworkSettings.Networks}}' "$app_id" "$db_id")" = "$(printf '2\n1')"
test "$(docker inspect -f '{{.Config.User}}' "$app_id")" = node
compose exec -T haku cat /app/LICENSE | cmp LICENSE -
test "$(db_sql compose "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname='haku_app'")" = 'f|f|f'
migrations=(apps/server/migrations/*.sql)
migration_count=${#migrations[@]}
test "$(db_sql compose 'SELECT count(*) FROM haku_migration')" = "$migration_count"
setup_code=$(compose logs --no-log-prefix --no-color haku | awk '/^One-time Haku owner setup code/ { getline; print }')
test -n "$setup_code"
HAKU_SMOKE_SETUP_CODE="$setup_code" node deploy/smoke.mjs seed

echo 'Verify database readiness recovers and display state survives restart.'
compose stop db
test "$(curl -sS --max-time 15 --cacert "$NODE_EXTRA_CA_CERTS" -o /dev/null -w '%{http_code}' "$HAKU_ORIGIN/health/live")" = 200
test "$(curl -sS --max-time 15 --cacert "$NODE_EXTRA_CA_CERTS" -o /dev/null -w '%{http_code}' "$HAKU_ORIGIN/health/ready")" = 503
compose up -d --wait --wait-timeout 90 db
compose restart haku
compose up -d --wait --wait-timeout 90
refresh_upstream
node deploy/smoke.mjs verify

echo 'Take a backup and rehearse an image upgrade with an additional migration.'
compose exec -T db bash -ceu '
  export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
  exec pg_dump -h 127.0.0.1 -U haku_bootstrap -Fc haku
' > "$workspace/haku.dump"
mkdir "$workspace/upgrade"
printf 'CREATE TABLE haku_smoke_upgrade (id integer PRIMARY KEY);\n' > "$workspace/upgrade/999999_compose_smoke_upgrade.sql"
cat > "$workspace/upgrade/Dockerfile" <<'DOCKER'
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
COPY 999999_compose_smoke_upgrade.sql /app/apps/server/migrations/999999_compose_smoke_upgrade.sql
DOCKER
docker build --build-arg "BASE_IMAGE=$original_image" --tag "$upgrade_image" "$workspace/upgrade"
compose stop haku
export HAKU_IMAGE="$upgrade_image"
compose up --no-deps --force-recreate --exit-code-from migrate migrate
compose up -d --wait --wait-timeout 90
refresh_upstream
test "$(db_sql compose 'SELECT count(*) FROM haku_migration')" = "$((migration_count + 1))"
node deploy/smoke.mjs verify

echo 'Restore the old backup into an isolated project and invalidate restored access.'
restore_compose up -d --wait --wait-timeout 90 db
restore_compose exec -T db bash -ceu '
  export PGPASSWORD="$(cat /run/secrets/db_bootstrap_password)"
  exec pg_restore -h 127.0.0.1 -U haku_bootstrap -d haku --role=haku_app --no-owner --no-privileges --single-transaction
' < "$workspace/haku.dump"
restore_compose run --rm --no-deps migrate invalidate-restored-access
test "$(db_sql restore_compose 'SELECT count(*) FROM haku_display WHERE active_revision_id IS NOT NULL')" = 1
test "$(db_sql restore_compose 'SELECT count(*) FROM haku_pairing WHERE revoked_at IS NOT NULL')" = 1
for table in haku_owner_session haku_pairing_link haku_control_grant; do
  test "$(db_sql restore_compose "SELECT count(*) FROM $table")" = 0
done
restore_compose up -d --wait --wait-timeout 90 haku
restore_address=$(restore_compose port haku 8080)
[[ $restore_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ && $restore_address != "$app_address" ]]
curl --fail --silent --show-error --max-time 15 "http://$restore_address/health/ready" >/dev/null
node deploy/smoke.mjs verify
echo 'Compose acceptance passed in the disposable stack.'

echo 'Boot and restart the v1 shell using a fresh database and separate logins.'
owner_password=$(openssl rand -hex 32)
serving_password=$(openssl rand -hex 32)
db_sql compose "CREATE ROLE haku_v1_migrator LOGIN PASSWORD '$owner_password'"
db_sql compose "CREATE ROLE haku_v1_server LOGIN PASSWORD '$serving_password'"
db_sql compose 'CREATE DATABASE haku_v1_shell OWNER haku_v1_migrator'

v1_migrate() {
  compose run --rm --no-deps \
    -e HAKU_DB_NAME=haku_v1_shell -e HAKU_DB_USER=haku_v1_migrator \
    -e HAKU_DB_PASSWORD_FILE= -e HAKU_DB_PASSWORD="$owner_password" \
    -e HAKU_V1_SERVING_ROLE=haku_v1_server migrate migrate-v1
}

v1_ready() {
  for attempt in {1..20}; do
    if docker exec "$v1_container" node -e \
      'fetch("http://127.0.0.1:8080/health/ready", { signal: AbortSignal.timeout(1000) }).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))'; then
      return
    fi
    sleep 1
  done
  docker logs "$v1_container"
  return 1
}

v1_migrate
compose run -d --name "$v1_container" --no-deps \
  -e HAKU_DB_NAME=haku_v1_shell -e HAKU_DB_USER=haku_v1_server \
  -e HAKU_DB_PASSWORD_FILE= -e HAKU_DB_PASSWORD="$serving_password" haku serve-v1
docker update --restart=no "$v1_container" >/dev/null
v1_ready
v1_setup_code=$(docker logs "$v1_container" | awk '/^One-time Haku v1 owner setup code/ { getline; print }')
test -n "$v1_setup_code"
v1_cookie=$(docker exec -i -e HAKU_SMOKE_SETUP_CODE="$v1_setup_code" "$v1_container" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
const response = await fetch('http://127.0.0.1:8080/api/v1/auth/bootstrap', {
  method: 'POST',
  headers: { origin: process.env.HAKU_ORIGIN, 'content-type': 'application/json' },
  body: JSON.stringify({ code: process.env.HAKU_SMOKE_SETUP_CODE, username: 'compose-owner', password: 'compose-only-owner-password' }),
})
assert.equal(response.status, 201)
assert.equal((await response.json()).role, 'owner')
console.log(response.headers.get('set-cookie').split(';')[0])
NODE
)
if v1_migrate >"$workspace/v1-contention.log" 2>&1; then
  echo 'Expected the running v1 server to exclude migrations.' >&2
  exit 1
fi
grep -q 'Another Haku v1 server or migration owns this database' "$workspace/v1-contention.log"
docker restart "$v1_container" >/dev/null
v1_ready
docker exec -i -e HAKU_SMOKE_OWNER_COOKIE="$v1_cookie" "$v1_container" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
const response = await fetch('http://127.0.0.1:8080/api/v1/spaces', {
  headers: { cookie: process.env.HAKU_SMOKE_OWNER_COOKIE },
})
assert.equal(response.status, 200)
assert.deepEqual((await response.json()).items.map(space => space.name), ['Home'])
NODE
db_sql compose "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'haku_v1_shell' AND application_name = 'haku-v1-serve'"
for attempt in {1..10}; do
  [[ $(docker inspect -f '{{.State.Running}}' "$v1_container") == true ]] || break
  sleep 1
done
test "$(docker inspect -f '{{.State.Running}} {{.State.ExitCode}}' "$v1_container")" = 'false 1'
echo 'Fresh v1 startup, Owner setup, session continuity across restart, migration exclusion, and lock-loss shutdown passed.'

echo 'Recover the v1 Owner password on the host and verify old sessions are revoked.'
recovered_password=$(openssl rand -hex 24)
printf '%s\n' "$recovered_password" | compose run --rm --no-deps -T \
  -e HAKU_DB_NAME=haku_v1_shell -e HAKU_DB_USER=haku_v1_server \
  -e HAKU_DB_PASSWORD_FILE= -e HAKU_DB_PASSWORD="$serving_password" haku recover-owner-v1
docker restart "$v1_container" >/dev/null
v1_ready
docker exec -i -e HAKU_SMOKE_OWNER_COOKIE="$v1_cookie" -e HAKU_SMOKE_OWNER_PASSWORD="$recovered_password" \
  "$v1_container" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
const old = await fetch('http://127.0.0.1:8080/api/v1/spaces', { headers: { cookie: process.env.HAKU_SMOKE_OWNER_COOKIE } })
assert.equal(old.status, 401)
const recovered = await fetch('http://127.0.0.1:8080/api/v1/auth/session', {
  method: 'POST',
  headers: { origin: process.env.HAKU_ORIGIN, 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'compose-owner', password: process.env.HAKU_SMOKE_OWNER_PASSWORD }),
})
assert.equal(recovered.status, 200)
assert.equal((await recovered.json()).role, 'owner')
NODE
echo 'V1 host-side Owner recovery passed.'
