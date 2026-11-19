#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
workspace=$(mktemp -d)
suffix=$(openssl rand -hex 6)
project="haku-smoke-$suffix"
restored="$project-restore"
restore_network="$restored-net"
proxy="$project-proxy"
export HAKU_IMAGE="haku-compose-smoke:$suffix"
original_image=$HAKU_IMAGE
upgrade_image="$original_image-upgrade"
export HAKU_PROXY_NETWORK="$project-net" HAKU_FIXTURE=1 HAKU_PROXY_ALIAS=haku
export HAKU_ORIGIN=https://127.0.0.1 HAKU_TRUSTED_PROXIES=127.0.0.1

compose() {
  docker compose --env-file /dev/null -p "$project" -f "$workspace/compose.yaml" "$@"
}

restore_compose() {
  HAKU_IMAGE="$original_image" HAKU_ORIGIN=https://haku-recovery.test \
    HAKU_PROXY_NETWORK="$restore_network" HAKU_PROXY_ALIAS=haku-recovery HAKU_TRUSTED_PROXIES=127.0.0.1 \
    docker compose --env-file /dev/null -p "$restored" -f "$workspace/compose.yaml" "$@"
}

cleanup() {
  if (( $? != 0 )); then
    compose ps -a || true
    restore_compose ps -a || true
    compose logs --no-color db migrate || true
    docker logs --tail 30 "$proxy" || true
  fi
  compose down -v >/dev/null 2>&1 || true
  restore_compose down -v >/dev/null 2>&1 || true
  docker rm -f "$proxy" >/dev/null 2>&1 || true
  docker network rm "$HAKU_PROXY_NETWORK" "$restore_network" >/dev/null 2>&1 || true
  docker image rm "$upgrade_image" "$original_image" >/dev/null 2>&1 || true
  rm -rf -- "$workspace"
}
trap cleanup EXIT

cp deploy/compose.yaml "$workspace/"
cp -R deploy/postgres-init "$workspace/"
install -d -m 0700 "$workspace/secrets"
(
  umask 022
  openssl rand -hex 32 > "$workspace/secrets/db-bootstrap-password"
  openssl rand -hex 32 > "$workspace/secrets/db-app-password"
  openssl rand -base64 32 > "$workspace/secrets/haku-encryption-key"
)
cp "$workspace/secrets/db-app-password" "$workspace/correct-password"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuComposeSmoke \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null
cat > "$workspace/default.conf" <<'NGINX'
map $http_upgrade $connection_upgrade {
  default upgrade;
  '' close;
}
server {
  listen 443 ssl;
  ssl_certificate /etc/nginx/smoke/tls.crt;
  ssl_certificate_key /etc/nginx/smoke/tls.key;
  access_log off;
  location / {
    resolver 127.0.0.11 ipv6=off valid=1s;
    set $upstream http://haku:8080;
    proxy_pass $upstream;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_read_timeout 75s;
  }
}
NGINX

echo 'Build the Haku image and start a disposable TLS reverse proxy.'
docker build --tag "$HAKU_IMAGE" .
docker network create "$HAKU_PROXY_NETWORK" >/dev/null
export HAKU_TRUSTED_PROXIES=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' "$HAKU_PROXY_NETWORK")
docker run -d --name "$proxy" --network "$HAKU_PROXY_NETWORK" -p 127.0.0.1::443 \
  -v "$workspace/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$workspace/tls.crt:/etc/nginx/smoke/tls.crt:ro" \
  -v "$workspace/tls.key:/etc/nginx/smoke/tls.key:ro" nginx:alpine >/dev/null
export HAKU_ORIGIN="https://$(docker port "$proxy" 443/tcp)"
export NODE_EXTRA_CA_CERTS="$workspace/tls.crt" HAKU_SMOKE_STATE="$workspace/smoke-state.json"

echo 'Verify a failed migration prevents Haku from starting.'
compose config --quiet
compose up -d --wait --wait-timeout 90 db
printf '%s\n' incorrect > "$workspace/secrets/db-app-password"
if compose up -d haku; then
  echo 'Expected migration failure.' >&2
  exit 1
fi
if compose ps --status running --services | grep -qx haku; then
  echo 'Haku started after a failed migration.' >&2
  exit 1
fi
cat "$workspace/correct-password" > "$workspace/secrets/db-app-password"
compose rm -f haku migrate
compose up -d --wait --wait-timeout 90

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
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' "$app_id" "$db_id")" = "$(printf '0\n0')"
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
test "$(db_sql compose 'SELECT count(*) FROM haku_migration')" = "$((migration_count + 1))"
node deploy/smoke.mjs verify

echo 'Restore the old backup into an isolated project and invalidate restored access.'
docker network create "$restore_network" >/dev/null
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
test "$(docker network inspect -f '{{len .Containers}}' "$restore_network")" = 1
node deploy/smoke.mjs verify
echo 'Compose acceptance passed in the disposable stack.'
