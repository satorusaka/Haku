#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export HAKU_CHROMIUM=${HAKU_CHROMIUM:-google-chrome}
if ! command -v "$HAKU_CHROMIUM" >/dev/null; then
  echo 'Set HAKU_CHROMIUM to an installed Chromium browser executable.' >&2
  exit 1
fi
"$HAKU_CHROMIUM" --version
# Widget measurement launches it through Playwright, which needs a path, not a command name.
HAKU_CHROMIUM=$(command -v "$HAKU_CHROMIUM")
export HAKU_CHROMIUM

npm run build
workspace=$(mktemp -d)
container=
cleanup() {
  if [[ -n $container ]]; then docker stop "$container" >/dev/null; fi
  rm -rf -- "$workspace"
}
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuDisplaySmoke \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null
container=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=disposable-browser-test -e POSTGRES_DB=haku_browser postgres:18.7-bookworm)
for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d haku_browser >/dev/null; then break; fi
  sleep 1
done
port=$(docker port "$container" 5432/tcp | sed 's/.*://')
export HAKU_BROWSER_FIXTURE_DATABASE="postgres://postgres:disposable-browser-test@127.0.0.1:$port/haku_browser"
export HAKU_BROWSER_FIXTURE_DIR="$workspace"
export NODE_EXTRA_CA_CERTS="$workspace/tls.crt"
node deploy/smoke-v1-clients.mjs
