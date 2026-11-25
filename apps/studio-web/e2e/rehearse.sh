#!/usr/bin/env bash
# Disposable Server v1 rehearsal for the React Studio. Needs Docker, OpenSSL and Google Chrome.
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.."
VITE_HAKU_REFERENCE_V1=1 npm run build --workspace @haku/display
npm run build --workspace @haku/studio
npm run build --workspace @haku/studio-web
workspace=$(mktemp -d)
container=
cleanup() {
  if [[ -n $container ]]; then docker stop "$container" >/dev/null; fi
  rm -rf -- "$workspace"
}
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=HakuStudioRehearsal \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$workspace/tls.key" -out "$workspace/tls.crt" 2>/dev/null
container=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=disposable-studio-rehearsal -e POSTGRES_DB=haku_rehearsal postgres:18.7-bookworm)
for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d haku_rehearsal >/dev/null 2>&1; then break; fi
  sleep 1
done
port=$(docker port "$container" 5432/tcp | sed 's/.*://')
export HAKU_REHEARSAL_DATABASE="postgres://postgres:disposable-studio-rehearsal@127.0.0.1:$port/haku_rehearsal"
export HAKU_REHEARSAL_DIR="$workspace"
export NODE_EXTRA_CA_CERTS="$workspace/tls.crt"
node apps/studio-web/e2e/rehearse.mjs "$@"
