#!/usr/bin/env bash

setup_project() {
  local directory=$1
  install -d -m 0700 "$directory" "$directory/secrets" "$directory/backups"
  cp compose.yaml "$directory/"
}

recovery_compose() {
  HAKU_ORIGIN=https://haku-workload-recovery.invalid \
    docker compose --env-file /dev/null -p "$project-recovery" -f "$workspace/recovery/compose.yaml" "$@"
}

measure_restore() {
  local owner_password integration_id resource_id restore_fixture begin archived_bytes archive_sha256
  {
    IFS= read -r owner_password
    IFS= read -r integration_id
    IFS= read -r resource_id
  } < "$workspace/restore-parameters"
  export HAKU_SMOKE_OWNER_USER=workload-owner
  export HAKU_SMOKE_OWNER_PASSWORD="$owner_password"
  restore_fixture=$(compose exec -T -e HAKU_SMOKE_OWNER_USER -e HAKU_SMOKE_OWNER_PASSWORD haku node --input-type=module - prepare \
    < deploy/smoke-v1-restore.mjs)
  compose run --rm -T backup
  cp "$workspace"/backups/*.dump "$workspace/workload.dump"
  archived_bytes=$(wc -c < "$workspace/workload.dump" | tr -d '[:space:]')
  archive_sha256=$(openssl dgst -sha256 -r "$workspace/workload.dump" | awk '{print $1}')
  begin=$(node -p 'Date.now()')

  setup_project "$workspace/recovery"
  install -d "$workspace/recovery/secrets/encryption"
  compose run --rm --no-deps -T --entrypoint cat setup /secrets/encryption/key > "$workspace/recovery/secrets/encryption/key"
  cp "$workspace/workload.dump" "$workspace/recovery/backups/"
  recovery_compose run --rm -T migrate
  recovery_compose run --rm -T restore workload.dump
  recovery_compose run --rm --no-deps -T migrate invalidate-restored-access-v1
  recovery_compose up -d --wait --wait-timeout 90 haku
  docker network connect "$network" "$(recovery_compose ps -q haku)"
  HAKU_SMOKE_RESTORE_FIXTURE="$restore_fixture" HAKU_SMOKE_PROVIDER_ID="$integration_id" \
    HAKU_SMOKE_RESOURCE_ID="$resource_id" HAKU_SMOKE_PROVIDER_TOKEN="$HAKU_WORKLOAD_TOKEN" \
    HAKU_SMOKE_PROVIDER_ENDPOINT=http://workload-provider:8081 \
    recovery_compose exec -T -e HAKU_SMOKE_OWNER_USER -e HAKU_SMOKE_OWNER_PASSWORD -e HAKU_SMOKE_RESTORE_FIXTURE \
    -e HAKU_SMOKE_PROVIDER_ID -e HAKU_SMOKE_RESOURCE_ID -e HAKU_SMOKE_PROVIDER_TOKEN -e HAKU_SMOKE_PROVIDER_ENDPOINT \
    haku node --input-type=module - verify < deploy/smoke-v1-restore.mjs
  node --input-type=module - "$output.restore.json" "$begin" "$archived_bytes" "$archive_sha256" <<'NODE'
import { writeFile } from 'node:fs/promises'
const [path, began, bytes, sha256] = process.argv.slice(2)
const elapsedSeconds = (Date.now() - Number(began)) / 1000
const archiveBytes = Number(bytes)
const passed = elapsedSeconds <= 1800 && archiveBytes <= 1024 ** 3
const result = { elapsedSeconds, archiveBytes, sha256, passed }
await writeFile(path, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
console.log(JSON.stringify(result))
if (!passed) process.exitCode = 1
NODE
}
