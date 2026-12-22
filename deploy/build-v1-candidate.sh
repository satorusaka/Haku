#!/usr/bin/env bash
set -Eeuo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
version=${1:?Usage: bash deploy/build-v1-candidate.sh v1.0.0-rc.1 /new/output/directory}
output=${2:?Set a new directory for the image archives and evidence.}
if [[ ! $version =~ ^v1\.[0-9]+\.[0-9]+-rc\.[0-9]+$ ]]; then
  echo 'Use a v1 release candidate version such as v1.0.0-rc.1.' >&2
  exit 1
fi
case "$(uname -s):$(uname -m)" in
  Linux:x86_64) architecture=amd64 ;;
  Linux:aarch64) architecture=arm64 ;;
  *) echo 'Build on native Linux amd64 or arm64.' >&2; exit 1 ;;
esac
revision=$(git rev-parse HEAD)
epoch=$(git log -1 --format=%ct)
mkdir -m 0700 "$output"
output=$(cd "$output" && pwd)
source_dir=$(mktemp -d)
trap 'rm -rf -- "$source_dir"' EXIT
git archive "$revision" | tar -xp -C "$source_dir"

build() {
  local image=$1 dockerfile=$2 tag=$1:$version
  docker buildx build --platform "linux/$architecture" --file "$source_dir/$dockerfile" \
    --provenance=false --sbom=false --build-arg "SOURCE_DATE_EPOCH=$epoch" \
    --label "org.opencontainers.image.revision=$revision" --label "org.opencontainers.image.version=$version" \
    --tag "$tag" --metadata-file "$output/$image.build.json" \
    --output "type=docker,dest=$output/$image.tar,rewrite-timestamp=true" "${@:3}" "$source_dir"
  gzip -n "$output/$image.tar"
  docker load --input "$output/$image.tar.gz"
  [[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$tag") == "linux/$architecture" ]]
  docker image inspect --format '{{.Id}}' "$tag" > "$output/$image.image-id"
}

build haku Dockerfile --build-arg "HAKU_BUILD_VERSION=$version" \
  --build-arg "HAKU_BUILD_COMMIT=$revision" --build-arg "HAKU_BUILD_DATE=$(date -u -d "@$epoch" +%Y-%m-%dT%H:%M:%SZ)"
build haku-postgres deploy/postgres.Dockerfile
(
  cd "$output"
  sha256sum haku.tar.gz haku-postgres.tar.gz > SHA256SUMS
)
printf 'version=%s\nrevision=%s\narchitecture=linux/%s\nsource_date_epoch=%s\n' \
  "$version" "$revision" "$architecture" "$epoch" > "$output/source.txt"
docker buildx version >> "$output/source.txt"
docker buildx inspect | awk '/BuildKit version/ { print }' >> "$output/source.txt" || true
