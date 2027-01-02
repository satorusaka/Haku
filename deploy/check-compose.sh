#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
workspace=$(mktemp -d)
suffix=$(openssl rand -hex 6)
project="haku-smoke-$suffix"
restored="$project-restore"
home="$project-home"
provider_container="$project-provider"
provider_network="$project-providers"
proxy_pid=
export HAKU_ORIGIN=https://haku-smoke.invalid HAKU_TRUSTED_PROXIES=
export HAKU_BIND_ADDRESS=127.0.0.1 HAKU_HOST_PORT=0
export HAKU_IMAGE="haku-compose-smoke:$suffix"
original_image=$HAKU_IMAGE
bad_image="$original_image-failed-migration"
upgrade_image="$original_image-upgrade"

compose() {
  docker compose --env-file /dev/null -p "$project" -f "$workspace/source/compose.yaml" "$@"
}

restore_compose() {
  HAKU_IMAGE="$original_image" HAKU_ORIGIN=https://haku-recovery.invalid \
    docker compose --env-file /dev/null -p "$restored" -f "$workspace/recovery/compose.yaml" "$@"
}

# No .env and nothing set but a free port, the way a first install at home runs.
home_compose() {
  env -u HAKU_ORIGIN -u HAKU_BIND_ADDRESS -u HAKU_TRUSTED_PROXIES HAKU_IMAGE="$original_image" HAKU_HOST_PORT="$home_port" "${home_env[@]}" \
    docker compose --env-file /dev/null -p "$home" -f "$workspace/home/compose.yaml" "$@"
}
home_port=3000
home_env=()

cleanup() {
  if (( $? != 0 )); then
    compose ps -a || true
    restore_compose ps -a || true
    home_compose ps -a || true
    home_compose logs --no-color haku || true
    compose logs --no-color db migrate || true
    restore_compose logs --no-color db migrate || true
    cat "$workspace/proxy.log" 2>/dev/null || true
  fi
  if [[ -n $proxy_pid ]]; then
    kill "$proxy_pid" 2>/dev/null || true
    wait "$proxy_pid" 2>/dev/null || true
  fi
  docker rm -f "$provider_container" >/dev/null 2>&1 || true
  compose down -v >/dev/null 2>&1 || true
  restore_compose down -v >/dev/null 2>&1 || true
  home_compose down -v >/dev/null 2>&1 || true
  # The setup job writes the secrets as root.
  docker run --rm --user 0:0 --volume "$workspace:/workspace" --entrypoint chown "$original_image" -R "$(id -u)" /workspace || true
  docker network rm "$provider_network" >/dev/null 2>&1 || true
  docker volume rm "${project}_pg_data" >/dev/null 2>&1 || true
  docker image rm "$bad_image" "$upgrade_image" "$original_image" >/dev/null 2>&1 || true
  rm -rf -- "$workspace"
}
trap cleanup EXIT

for target in source recovery home; do
  install -d -m 0700 "$workspace/$target" "$workspace/$target/secrets" "$workspace/$target/backups"
  cp compose.yaml "$workspace/$target/"
done

openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuComposeSmoke \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null

echo 'Build the v1 image and start a disposable HTTPS proxy for the published port.'
if [[ -n ${HAKU_VERIFY_APP_IMAGE:-} ]]; then
  docker image tag "$HAKU_VERIFY_APP_IMAGE" "$original_image"
else
  docker build --build-arg HAKU_BUILD_VERSION=0.0.0-smoke --tag "$original_image" .
fi
HAKU_SMOKE_VERSION=$(docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$original_image" | sed -n 's/^HAKU_BUILD_VERSION=//p')
export HAKU_SMOKE_VERSION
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
export NODE_EXTRA_CA_CERTS="$workspace/tls.crt"

refresh_upstream() {
  app_address=$(compose port haku 8080)
  [[ $app_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ ]]
  printf '%s\n' "${app_address##*:}" > "$workspace/upstream-port"
}

db_sql() {
  local target=$1 query=$2
  "$target" exec -T db bash -ceu '
    export PGPASSWORD="$(cat /run/haku/db-admin/password)"
    exec psql -X -h 127.0.0.1 -U haku_bootstrap -d haku_v1 -At -v ON_ERROR_STOP=1 -c "$1"
  ' _ "$query"
}

# The host user can't write in the folders the setup job makes, so go through its container.
in_secrets() {
  compose run --rm --no-deps -T --entrypoint sh setup -ceu "cd /secrets; $1"
}

verify_not_serving() {
  if compose ps --status running --services | grep -qx haku; then
    echo 'Haku served after a failed migration.' >&2
    exit 1
  fi
}

expect_blocked() {
  local service=$1 message=$2
  if compose up -d haku; then
    echo "Expected $service to fail." >&2
    exit 1
  fi
  verify_not_serving
  # Not grep -q: it stops reading at the match, and docker compose then fails on its next line.
  compose logs --no-color "$service" | grep "$message" >/dev/null
}

echo 'Install v1 from the Compose file alone, then verify incomplete or wrong secrets block serving.'
compose config --quiet
docker volume create --label haku.smoke=preview "${project}_pg_data" >/dev/null
compose up -d --wait --wait-timeout 90
secrets_digest=$(in_secrets 'find . -type f | sort | xargs sha256sum')
test "$(wc -l <<< "$secrets_digest")" = 4
in_secrets 'test "$(stat -c %a .)" = 700'
compose stop haku
in_secrets 'mv encryption/key encryption/kept'
expect_blocked setup 'Missing from the secrets folder: encryption/key'
in_secrets 'mv encryption/kept encryption/key; mv db-migration/password db-migration/kept; echo incorrect > db-migration/password'
expect_blocked migrate 'The database refused Haku’s password'
in_secrets 'mv db-migration/kept db-migration/password'
compose up -d --wait --wait-timeout 90
test "$(in_secrets 'find . -type f | sort | xargs sha256sum')" = "$secrets_digest"
refresh_upstream

echo 'Verify service isolation, database privileges, and both client asset bundles over HTTPS.'
app_id=$(compose ps -q haku)
db_id=$(compose ps -q db)
migrate_id=$(compose ps -aq migrate)
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$app_id" "$db_id" "$migrate_id")" = "$(printf '1\n0\n0')"
test "$(docker inspect -f '{{len .NetworkSettings.Networks}}' "$app_id" "$db_id")" = "$(printf '2\n1')"
test "$(docker inspect -f '{{.Config.User}}' "$app_id" "$migrate_id")" = "$(printf 'node\n0:0')"
test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Name}}{{end}}{{end}}' "$db_id")" = "${project}_v1_pg_data"
test "$(docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$app_id" | awk NF | LC_ALL=C sort)" = \
  "$(printf '/run/haku/db-app\n/run/haku/encryption\n/var/cache/haku')"
test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/cache/haku"}}{{.Name}}{{end}}{{end}}' "$app_id")" = "${project}_v1_cache"
compose exec -T haku sh -ceu 'test "$(id -un)" = node && test -w /var/cache/haku'
test "$(docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$db_id" | awk NF | LC_ALL=C sort)" = \
  "$(printf '/run/haku/db-admin\n/var/lib/postgresql')"
test "$(docker inspect -f '{{.HostConfig.LogConfig.Type}}' "$app_id" "$db_id" "$migrate_id")" = "$(printf 'local\nlocal\nlocal')"
compose exec -T haku sh -ceu 'command -v node && ! command -v npm && ! command -v yarn' >/dev/null
compose exec -T haku cat /app/LICENSE | cmp LICENSE -
test "$(db_sql compose "SELECT count(*) FROM pg_roles WHERE rolname IN ('haku_app', 'haku_migrator') AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)")" = 2
test "$(db_sql compose "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'haku_v1'")" = haku_migrator
test "$(db_sql compose "SELECT has_database_privilege('haku_app', 'haku_v1', 'CREATE'), has_schema_privilege('haku_app', 'haku_v1', 'CREATE'), has_table_privilege('haku_app', 'haku_v1.migrations', 'UPDATE')")" = 'f|f|f'
migrations=(apps/server/migrations/v1/*.sql)
migration_count=${#migrations[@]}
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$migration_count"

setup_code=$(compose logs --no-log-prefix --no-color haku | awk '/^One-time Haku v1 owner setup code/ { getline; code = $0 } END { print code }')
test -n "$setup_code"
HAKU_SMOKE_OWNER_PASSWORD=$(openssl rand -hex 24)
export HAKU_SMOKE_OWNER_PASSWORD
v1_cookie=$(HAKU_SMOKE_SETUP_CODE="$setup_code" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
const origin = process.env.HAKU_ORIGIN
const get = path => fetch(origin + path, { signal: AbortSignal.timeout(5000) })
for (const path of ['/health/live', '/health/ready', '/display/sw.js']) {
  assert.equal((await get(path)).status, 200, path)
}
for (const [page, prefix] of [['/studio/', '/studio/assets/'], ['/display/shell', '/display/assets/']]) {
  const response = await get(page)
  assert.equal(response.status, 200, page)
  const asset = (await response.text()).match(/<script[^>]+src="([^"]+\.js)"/)?.[1]
  assert.ok(asset?.startsWith(prefix), page)
  assert.equal((await get(asset)).status, 200, asset)
}
// The Display is built with the server's version, which a paired screen reports as its app version.
const displayAssets = (await (await get('/display/sw.js')).text()).match(/\/display\/assets\/[\w.-]+\.js/g) ?? []
const scripts = await Promise.all(displayAssets.map(async asset => (await get(asset)).text()))
assert.ok(process.env.HAKU_SMOKE_VERSION && scripts.some(script => script.includes(process.env.HAKU_SMOKE_VERSION)), 'display version')
assert.equal((await get('/api/v1/studio/auth/session')).status, 404)
const response = await fetch(origin + '/api/v1/auth/bootstrap', {
  method: 'POST',
  headers: { origin, 'content-type': 'application/json' },
  body: JSON.stringify({
    code: process.env.HAKU_SMOKE_SETUP_CODE, username: 'compose-owner', password: process.env.HAKU_SMOKE_OWNER_PASSWORD,
  }),
  signal: AbortSignal.timeout(10000),
})
assert.equal(response.status, 201)
assert.equal((await response.json()).role, 'owner')
assert.match(response.headers.get('set-cookie'), /;\s*Secure/i)
console.log(response.headers.get('set-cookie').split(';')[0])
NODE
)
unset setup_code

echo 'Verify the Studio live connection opens through the HTTPS proxy.'
HAKU_SMOKE_OWNER_COOKIE="$v1_cookie" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
const origin = process.env.HAKU_ORIGIN
const socket = new WebSocket(origin.replace(/^https:/, 'wss:') + '/api/v1/studio/stream', ['haku.studio.v1'], {
  headers: { origin, cookie: process.env.HAKU_SMOKE_OWNER_COOKIE },
})
const timer = setTimeout(() => socket.terminate(), 10000)
const [data] = await once(socket, 'message')
clearTimeout(timer)
const frame = JSON.parse(String(data))
assert.equal(socket.protocol, 'haku.studio.v1')
assert.deepEqual([frame.v, frame.seq, frame.type], [1, 1, 'sync'])
socket.close()
NODE

echo 'Enroll a stand-in Home Assistant on an isolated Docker network and verify reconnect.'
provider_token=$(openssl rand -hex 32)
docker network create --internal "$provider_network" >/dev/null
docker network connect "$provider_network" "$app_id"
docker run -d --name "$provider_container" --network "$provider_network" --network-alias smoke-provider \
  -e HAKU_SMOKE_PROVIDER_TOKEN="$provider_token" \
  --mount "type=bind,src=$PWD/deploy/smoke-provider.mjs,dst=/app/deploy/smoke-provider.mjs,readonly" \
  --mount "type=bind,src=$PWD/apps/server/test-support/fake-ha-v1.mjs,dst=/app/apps/server/test-support/fake-ha-v1.mjs,readonly" \
  --entrypoint node "$original_image" /app/deploy/smoke-provider.mjs >/dev/null

provider_check() {
  compose exec -T -e HAKU_SMOKE_OWNER_COOKIE="$v1_cookie" -e HAKU_SMOKE_PROVIDER_TOKEN="$provider_token" \
    -e HAKU_SMOKE_PROVIDER_ID="${1:-}" -e HAKU_SMOKE_RESOURCE_ID="${2:-}" haku node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

async function waitFor(check) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = await check()
    if (result) return result
    await sleep(150)
  }
  throw new Error('The disposable provider did not reach its expected state.')
}

const { HAKU_ORIGIN: origin, HAKU_SMOKE_OWNER_COOKIE: cookie, HAKU_SMOKE_PROVIDER_TOKEN: credential } = process.env
const endpoint = 'http://smoke-provider:8123'
await waitFor(async () => {
  try {
    return (await fetch('http://smoke-provider:8123/ready', { signal: AbortSignal.timeout(500) })).status === 404
  } catch {
    return false
  }
})
const request = (path, method = 'GET', input) => fetch('http://127.0.0.1:8080/api/v1' + path, {
  method, headers: { cookie, origin, 'x-haku-widget-format': '1', ...(input ? { 'content-type': 'application/json' } : {}) },
  body: input ? JSON.stringify(input) : undefined, signal: AbortSignal.timeout(10000),
})
let id = process.env.HAKU_SMOKE_PROVIDER_ID
if (!id) {
  const { items: providers } = await (await request('/integration-providers')).json()
  const { extensionId } = providers.find(item => item.title === 'Home Assistant')
  const input = { name: 'Compose provider', kind: 'extension', extensionId, endpoint, credential }
  const probe = await request('/integrations/test', 'POST', input)
  assert.equal(probe.status, 200)
  assert.equal((await probe.json()).result, 'ready')
  const created = await request('/integrations', 'POST', input)
  assert.equal(created.status, 201, await created.clone().text())
  id = (await created.json()).id
} else {
  assert.equal((await request('/integrations/' + id + '/reconnect', 'POST')).status, 202)
}
await waitFor(async () => (await (await request('/integrations/' + id)).json()).status === 'ready')
const catalog = await request('/integrations/' + id + '/resources')
assert.equal(catalog.status, 200)
const { items } = await catalog.json()
assert.equal(items.length, 1)
assert.equal(items[0].label, 'Fixture front light')
assert.ok(items[0].capabilities.includes('light.power.v1'))
assert.equal(items[0].availability, 'ready')
const previous = process.env.HAKU_SMOKE_RESOURCE_ID
if (previous) assert.equal(items[0].id, previous)
console.log(id, items[0].id)
NODE
}

provider_ids=$(provider_check)
read -r enrolled_provider_id enrolled_resource_id <<< "$provider_ids"
docker restart "$provider_container" >/dev/null
provider_check "$enrolled_provider_id" "$enrolled_resource_id" >/dev/null

echo 'Verify starting again changes nothing, and the serving lock protects restored-access invalidation.'
compose up -d --wait --wait-timeout 90
test "$(compose ps -q haku)" = "$app_id"
if compose run --rm --no-deps -T migrate invalidate-restored-access-v1 >"$workspace/rejected.log" 2>&1; then
  echo 'Expected invalidate-restored-access-v1 to refuse a database that is serving.' >&2
  exit 1
fi
grep -q 'Another Haku v1 server or migration owns this database' "$workspace/rejected.log"

echo 'Verify lock loss shuts down Haku, then recover the Owner password offline.'
docker update --restart=no "$app_id" >/dev/null
test "$(db_sql compose "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'haku_v1' AND application_name = 'haku-v1-serve'")" = t
for attempt in {1..15}; do
  [[ $(docker inspect -f '{{.State.Running}}' "$app_id") == true ]] || break
  sleep 1
done
test "$(docker inspect -f '{{.State.Running}} {{.State.ExitCode}}' "$app_id")" = 'false 1'
HAKU_SMOKE_OWNER_PASSWORD=$(openssl rand -hex 24)
printf '%s\n' "$HAKU_SMOKE_OWNER_PASSWORD" | compose run --rm --no-deps -T haku recover-owner-v1
docker update --restart=unless-stopped "$app_id" >/dev/null
compose up -d --wait --wait-timeout 90 haku
refresh_upstream
HAKU_SMOKE_OLD_COOKIE="$v1_cookie" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict'
const response = await fetch(process.env.HAKU_ORIGIN + '/api/v1/spaces', {
  headers: { cookie: process.env.HAKU_SMOKE_OLD_COOKIE }, signal: AbortSignal.timeout(5000),
})
assert.equal(response.status, 401)
NODE

echo 'Create a populated backup for recovery, then exercise failed and successful forward migrations.'
v1_restore_fixture=$(compose exec -T -e HAKU_SMOKE_OWNER_PASSWORD haku node --input-type=module - prepare < deploy/smoke-v1-restore.mjs)
compose run --rm -T backup
backups=("$workspace"/source/backups/*.dump)
test "${#backups[@]}" = 1
cp "${backups[0]}" "$workspace/v1.dump"
compose logs --no-color setup haku db migrate > "$workspace/source.log"
compose exec -T db pg_restore --no-owner --data-only --file=- < "$workspace/v1.dump" > "$workspace/archive.sql"
for sentinel in "$provider_token" "$HAKU_SMOKE_OWNER_PASSWORD" "${v1_cookie#*=}"; do
  if grep -Fq -- "$sentinel" "$workspace/source.log" "$workspace/archive.sql"; then
    echo 'A plaintext credential appeared in a log or the database archive.' >&2
    exit 1
  fi
done
mkdir "$workspace/upgrade"
printf 'FROM %s\nCOPY 9999_compose_smoke_upgrade.sql /app/apps/server/migrations/v1/9999_compose_smoke_upgrade.sql\n' \
  "$original_image" > "$workspace/upgrade/Dockerfile"
printf 'CREATE TABLE haku_v1.compose_upgrade (id integer PRIMARY KEY);\nSELECT 1/0;\n' > "$workspace/upgrade/9999_compose_smoke_upgrade.sql"
docker build --tag "$bad_image" "$workspace/upgrade"
printf 'CREATE TABLE haku_v1.compose_upgrade (id integer PRIMARY KEY);\n' > "$workspace/upgrade/9999_compose_smoke_upgrade.sql"
docker build --tag "$upgrade_image" "$workspace/upgrade"
compose stop haku
export HAKU_IMAGE="$bad_image"
if compose up -d haku; then
  echo 'Expected fixture SQL failure.' >&2
  exit 1
fi
verify_not_serving
update_backups=("$workspace"/source/backups/*-before-update.dump)
test "${#update_backups[@]}" = 1 && test -s "${update_backups[0]}"
test "$(stat -c '%a %u' "${update_backups[0]}")" = "600 $(id -u)"
compose logs --no-color db | grep 'division by zero'
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$migration_count"
test "$(db_sql compose "SELECT to_regclass('haku_v1.compose_upgrade') IS NULL")" = t

export HAKU_IMAGE="$original_image"
compose up -d --wait --wait-timeout 90 haku
refresh_upstream
HAKU_SMOKE_RESTORE_FIXTURE="$v1_restore_fixture" node deploy/smoke-v1-restore.mjs continuity

compose stop haku
export HAKU_IMAGE="$upgrade_image"
if compose run --rm --no-deps -T -e HAKU_BACKUPS_DIR=/missing migrate >"$workspace/rejected.log" 2>&1; then
  echo 'Expected a failed backup to stop the update.' >&2
  exit 1
fi
grep -q 'Your data is unchanged' "$workspace/rejected.log"
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$migration_count"
compose up --no-deps --force-recreate --exit-code-from migrate migrate
compose up -d --wait --wait-timeout 90 haku
refresh_upstream
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$((migration_count + 1))"
HAKU_SMOKE_RESTORE_FIXTURE="$v1_restore_fixture" node deploy/smoke-v1-restore.mjs continuity
# One from the failed upgrade and one from this. Starting again updates nothing, so it adds none.
compose up --no-deps --force-recreate --exit-code-from migrate migrate
update_backups=("$workspace"/source/backups/*-before-update.dump)
test "${#update_backups[@]}" = 2

echo 'Undo the upgrade: the earlier image with the automatic backup, keeping sign-ins, pairings and saved credentials.'
if compose run --rm -T restore "${update_backups[1]##*/}" >"$workspace/rejected.log" 2>&1; then
  echo 'Expected the restore to refuse a database that is serving.' >&2
  exit 1
fi
grep -q 'Haku is using the database' "$workspace/rejected.log"
compose stop haku
export HAKU_IMAGE="$original_image"
expect_blocked migrate 'migration history does not match this image'
head -c 1000 "$workspace/v1.dump" > "$workspace/source/backups/broken.dump"
if compose run --rm -T restore broken.dump; then
  echo 'Expected a broken backup to be refused.' >&2
  exit 1
fi
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$((migration_count + 1))"
compose run --rm -T restore "${update_backups[1]##*/}"
test "$(db_sql compose "SELECT string_agg(datname, ' ' ORDER BY datname) FROM pg_database WHERE datname LIKE 'haku%'")" = haku_v1
test "$(db_sql compose "SELECT has_database_privilege('haku_app', 'haku_v1', 'CREATE'), has_database_privilege('public', 'haku_v1', 'CONNECT')")" = 'f|f'
ls "$workspace"/source/backups/*-before-restore.dump >/dev/null
compose up -d --wait --wait-timeout 90 haku
refresh_upstream
test "$(db_sql compose 'SELECT count(*) FROM haku_v1.migrations')" = "$migration_count"
HAKU_SMOKE_RESTORE_FIXTURE="$v1_restore_fixture" node deploy/smoke-v1-restore.mjs continuity

echo 'Restore the backup on a new server with only the encryption key, and invalidate restored access.'
install -d "$workspace/recovery/secrets/encryption"
in_secrets 'cat encryption/key' > "$workspace/recovery/secrets/encryption/key"
cp "$workspace/v1.dump" "$workspace/recovery/backups/"
restore_compose run --rm -T migrate
restore_compose run --rm -T restore v1.dump
if restore_compose run --rm --no-deps -T haku invalidate-restored-access-v1 >"$workspace/rejected.log" 2>&1; then
  echo 'Expected restored-access invalidation to refuse the serving login.' >&2
  exit 1
fi
grep -q 'Reset restored Haku v1 access with the schema migration login' "$workspace/rejected.log"
restore_compose run --rm --no-deps -T migrate invalidate-restored-access-v1
restore_compose run --rm --no-deps -T migrate invalidate-restored-access-v1
restore_compose up -d --wait --wait-timeout 90 haku
restore_address=$(restore_compose port haku 8080)
[[ $restore_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ && $restore_address != "$app_address" ]]
docker network connect "$provider_network" "$(restore_compose ps -q haku)"
HAKU_SMOKE_RESTORE_FIXTURE="$v1_restore_fixture" HAKU_SMOKE_PROVIDER_ID="$enrolled_provider_id" \
  HAKU_SMOKE_RESOURCE_ID="$enrolled_resource_id" HAKU_SMOKE_PROVIDER_TOKEN="$provider_token" \
  HAKU_SMOKE_PROVIDER_ENDPOINT=http://smoke-provider:8123 \
  restore_compose exec -T -e HAKU_SMOKE_OWNER_PASSWORD -e HAKU_SMOKE_RESTORE_FIXTURE -e HAKU_SMOKE_PROVIDER_ID \
  -e HAKU_SMOKE_RESOURCE_ID -e HAKU_SMOKE_PROVIDER_TOKEN -e HAKU_SMOKE_PROVIDER_ENDPOINT haku node --input-type=module - verify < deploy/smoke-v1-restore.mjs
test "$(docker volume inspect -f '{{index .Labels "haku.smoke"}}' "${project}_pg_data")" = preview
echo 'Install from the Compose file with no settings, and open it over plain HTTP from the home network.'
restore_compose down -v >/dev/null
home_port=$(node -e "const server = require('node:net').createServer().listen(0, () => { console.log(server.address().port); server.close() })")
rmdir "$workspace/home/secrets" "$workspace/home/backups"
home_compose up -d --wait --wait-timeout 90
test "$(docker inspect -f '{{(index (index .HostConfig.PortBindings "8080/tcp") 0).HostIp}}' "$(home_compose ps -q haku)")" = ''
setup_link=$(home_compose logs --no-log-prefix --no-color haku | sed -n 's/^Or open //p')
home_cookie=$(HAKU_SMOKE_SETUP_LINK="$setup_link" HAKU_SMOKE_PORT="$home_port" node deploy/smoke-home-network.mjs)

echo 'Give that server an HTTPS address: only this server reaches the port, and the HTTP sign-in ends.'
home_env=(HAKU_ORIGIN=https://haku-home.invalid)
home_compose up -d --wait --wait-timeout 90
test "$(home_compose port haku 8080)" = "127.0.0.1:$home_port"
test "$(curl -fsS -H "Cookie: $home_cookie" "http://127.0.0.1:$home_port/api/v1/auth/state" | node -p 'JSON.parse(require("node:fs").readFileSync(0)).account')" = null
echo 'V1 Compose install, upgrade, isolated restoration, and plain HTTP install passed.'
