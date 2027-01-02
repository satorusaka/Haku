#!/usr/bin/env bash
# Upgrades a working installation of the previous release, then undoes the upgrade.
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
old_compose=$(realpath "${1:?Usage: bash deploy/check-upgrade.sh /path/to/previous/compose.yaml previous-image new-image}")
old_image=${2:?Name the previous release’s image}
new_image=${3:?Name the new image}
workspace=$(mktemp -d)
project="haku-upgrade-$(openssl rand -hex 6)"
export HAKU_ORIGIN=https://haku-upgrade.invalid HAKU_HOST_PORT=0

compose() {
  docker compose --env-file /dev/null -p "$project" -f "$workspace/compose.yaml" "$@"
}

cleanup() {
  if (( $? != 0 )); then
    compose ps -a || true
    compose logs --no-color --tail 40 setup migrate haku || true
  fi
  compose --profile tools down -v >/dev/null 2>&1 || true
  # The setup job writes the secrets as root.
  docker run --rm --user 0:0 --volume "$workspace:/workspace" --entrypoint chown "$new_image" -R "$(id -u)" /workspace || true
  rm -rf -- "$workspace"
}
trap cleanup EXIT

install_release() {
  cp "$1" "$workspace/compose.yaml"
  export HAKU_IMAGE=$2
}

migrations() {
  compose exec -T db psql -X -U haku_bootstrap -d haku_v1 -At -c 'SELECT count(*) FROM haku_v1.migrations'
}

# continuity: the display has the revision it was published with. upgrade: it shows the same pages, maybe published
# again by a release with other built-in widgets.
verify() {
  compose exec -T -e HAKU_SMOKE_RESTORE_FIXTURE="$fixture" -e HAKU_SMOKE_UPSTREAM=http://127.0.0.1:8080 \
    haku node --input-type=module - "$1" < deploy/smoke-v1-restore.mjs
}

install -d -m 0700 "$workspace/secrets" "$workspace/backups"
echo "Install $old_image and publish a page to a paired display."
install_release "$old_compose" "$old_image"
compose up -d --wait --wait-timeout 90
setup_code=$(compose logs --no-log-prefix --no-color haku | awk '/^One-time Haku v1 owner setup code/ { getline; code = $0 } END { print code }')
HAKU_SMOKE_OWNER_PASSWORD=$(openssl rand -hex 24)
export HAKU_SMOKE_OWNER_PASSWORD
compose exec -T -e HAKU_SMOKE_OWNER_PASSWORD -e HAKU_SMOKE_SETUP_CODE="$setup_code" haku node --input-type=module - <<'NODE'
const response = await fetch('http://127.0.0.1:8080/api/v1/auth/bootstrap', {
  method: 'POST', headers: { origin: process.env.HAKU_ORIGIN, 'content-type': 'application/json' },
  body: JSON.stringify({ code: process.env.HAKU_SMOKE_SETUP_CODE, username: 'compose-owner', password: process.env.HAKU_SMOKE_OWNER_PASSWORD }),
})
if (response.status !== 201) throw Error('Setup failed: ' + response.status)
NODE
fixture=$(compose exec -T -e HAKU_SMOKE_OWNER_PASSWORD haku node --input-type=module - prepare < deploy/smoke-v1-restore.mjs)
old_migrations=$(migrations)
compose run --rm -T backup
backup=$(basename "$workspace"/backups/*.dump)

echo "Upgrade to $new_image the way the notes say."
install_release compose.yaml "$new_image"
compose up -d --wait --wait-timeout 90
verify upgrade
# With HAKU_ORIGIN set, the port stays closed to the network (ADR-043).
[[ $(compose port haku 8080) == 127.0.0.1:* ]]
new_migrations=$(migrations)
if [[ $new_migrations != "$old_migrations" ]]; then
  # The one Haku made by itself.
  backup=$(basename "$workspace"/backups/*-before-update.dump)
fi

echo 'Undo the upgrade.'
install_release "$old_compose" "$old_image"
if [[ $new_migrations == "$old_migrations" ]]; then
  compose up -d --wait --wait-timeout 90
  verify upgrade
elif compose up -d haku; then
  echo 'The previous release started on a newer database.' >&2
  exit 1
fi
compose stop haku
compose run --rm -T restore "$backup"
compose up -d --wait --wait-timeout 90
verify continuity
test "$(migrations)" = "$old_migrations"
echo "Upgrade from $old_migrations to $new_migrations migrations and back passed."
