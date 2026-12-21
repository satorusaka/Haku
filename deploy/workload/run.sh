#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
mode=${1:-quick}
output=${2:?Usage: bash deploy/workload/run.sh quick-or-release /path/to/result.json}
[[ $mode == quick || $mode == release ]]
source deploy/workload/restore.sh
workspace=$(mktemp -d "${TMPDIR:-/tmp}/haku-load.XXXXXXXX")
suffix=$(openssl rand -hex 6)
project="haku-load-$suffix"
network="$project-provider"
provider="$project-fixture"
proxy_pid=

export HAKU_IMAGE="haku-workload:$suffix"
export HAKU_POSTGRES_IMAGE="haku-workload-postgres:$suffix"
export HAKU_ORIGIN=https://haku-workload.invalid HAKU_BIND_ADDRESS=127.0.0.1 HAKU_HOST_PORT=0 HAKU_TRUSTED_PROXIES=
HAKU_WORKLOAD_TOKEN=$(openssl rand -hex 32)
export HAKU_WORKLOAD_TOKEN

compose() {
  docker compose --env-file /dev/null -p "$project" -f "$workspace/compose.yaml" "$@"
}

cleanup() {
  if (( $? != 0 )); then
    compose ps -a || true
    compose logs --no-color --tail 15 db migrate || true
    cat "$workspace/proxy.log" 2>/dev/null || true
  fi
  if [[ -n $proxy_pid ]]; then
    kill "$proxy_pid" 2>/dev/null || true
    wait "$proxy_pid" 2>/dev/null || true
  fi
  docker rm -f "$provider" >/dev/null 2>&1 || true
  compose down -v >/dev/null 2>&1 || true
  if [[ -f $workspace/recovery/compose.yaml ]]; then
    recovery_compose down -v >/dev/null 2>&1 || true
  fi
  docker network rm "$network" >/dev/null 2>&1 || true
  docker image rm "$HAKU_IMAGE" "$HAKU_POSTGRES_IMAGE" >/dev/null 2>&1 || true
  rm -rf -- "$workspace"
}
trap cleanup EXIT

umask 077
if [[ -e $output || -e $output.samples.ndjson || -e $output.restore.json ]]; then
  echo 'Choose a new path for the workload results.' >&2
  exit 1
fi
setup_project "$workspace"
(umask 022; openssl rand -base64 32 > "$workspace/deploy/secrets/haku-encryption-key")
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuWorkload \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null

revision=${HAKU_WORKLOAD_REVISION:-$(git rev-parse HEAD)}
[[ $revision =~ ^[a-f0-9]{40}$ ]]
if [[ -n ${HAKU_WORKLOAD_TEST_IMAGE:-} ]]; then
  docker image tag "$HAKU_WORKLOAD_TEST_IMAGE" "$HAKU_IMAGE"
else
  docker build --build-arg "HAKU_BUILD_VERSION=fixture.${revision:0:12}" --tag "$HAKU_IMAGE" .
fi
if [[ -n ${HAKU_WORKLOAD_TEST_POSTGRES_IMAGE:-} ]]; then
  docker image tag "$HAKU_WORKLOAD_TEST_POSTGRES_IMAGE" "$HAKU_POSTGRES_IMAGE"
else
  docker build --file deploy/postgres.Dockerfile --tag "$HAKU_POSTGRES_IMAGE" .
fi
export HAKU_WORKLOAD_IMAGE_ID HAKU_WORKLOAD_POSTGRES_ID
HAKU_WORKLOAD_IMAGE_ID=$(docker image inspect -f '{{.Id}}' "$HAKU_IMAGE")
HAKU_WORKLOAD_POSTGRES_ID=$(docker image inspect -f '{{.Id}}' "$HAKU_POSTGRES_IMAGE")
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
export HAKU_WORKLOAD_UPSTREAM_FILE="$workspace/upstream-port"

compose up -d --wait --wait-timeout 90 haku
app=$(compose ps -q haku)
db=$(compose ps -q db)
app_address=$(compose port haku 8080)
[[ $app_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ ]]
printf '%s\n' "${app_address##*:}" > "$workspace/upstream-port"
docker network create --internal "$network" >/dev/null
docker network connect "$network" "$app"
docker run -d --name "$provider" -p 127.0.0.1::8080 \
  --env HAKU_WORKLOAD_TOKEN --mount "type=bind,src=$PWD/deploy/workload,dst=/app/deploy/workload,readonly" \
  --mount "type=bind,src=$PWD/apps/server/test-support/fake-ha-v1.mjs,dst=/app/apps/server/test-support/fake-ha-v1.mjs,readonly" \
  --entrypoint node "$HAKU_IMAGE" /app/deploy/workload/provider.mjs >/dev/null
docker network connect --alias workload-provider "$network" "$provider"
provider_address=$(docker port "$provider" 8080/tcp)
[[ $provider_address =~ ^127\.0\.0\.1:[1-9][0-9]*$ ]]
setup_code=$(compose logs --no-log-prefix --no-color haku | awk '/^One-time Haku v1 owner setup code/ { getline; print }')
test -n "$setup_code"

workload_status=0
HAKU_WORKLOAD_RESTORE_PARAMETERS="$workspace/restore-parameters" HAKU_WORKLOAD_SETUP_CODE="$setup_code" HAKU_WORKLOAD_PROVIDER="http://$provider_address" HAKU_WORKLOAD_REVISION="$revision" \
  node deploy/workload/drive.mjs "$mode" "$output" "$app" "$db" || workload_status=$?
unset setup_code
if (( workload_status != 0 )) && [[ ! -s $workspace/restore-parameters ]]; then
  exit "$workload_status"
fi
measure_restore
exit "$workload_status"
