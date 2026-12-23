#!/usr/bin/env bash
# Fails when an image has a serious vulnerability that an update fixes. The findings go to the given file.
set -Eeuo pipefail

image=${1:?Usage: bash deploy/scan-image.sh image /path/to/findings.txt}
findings=${2:?Name a file for the findings}
version=0.76.2
case "$(uname -m)" in
  x86_64) platform=Linux-64bit checksum=bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf ;;
  aarch64) platform=Linux-ARM64 checksum=ab9d51f86e6a5fb936f605faff6b593ac51bc378fff4d3e8b9d58358b9c367c3 ;;
  *) echo 'Scan on Linux amd64 or arm64.' >&2; exit 1 ;;
esac
workspace=$(mktemp -d)
trap 'rm -rf -- "$workspace"' EXIT
archive="$workspace/trivy.tar.gz"
curl --fail --silent --show-error --location --max-time 90 --output "$archive" \
  "https://github.com/aquasecurity/trivy/releases/download/v$version/trivy_${version}_$platform.tar.gz"
printf '%s  %s\n' "$checksum" "$archive" | sha256sum -c -
tar -xzf "$archive" -C "$workspace" trivy
status=0
"$workspace/trivy" image --cache-dir "$workspace/cache" --no-progress --scanners vuln --image-src docker --severity HIGH,CRITICAL \
  --ignore-unfixed --format json --output "$workspace/report.json" --exit-code 9 "$image" || status=$?
# Any other failure is the scanner's own.
if (( status != 0 && status != 9 )); then exit "$status"; fi
jq -r '.Results[]?.Vulnerabilities[]? | "- \(.VulnerabilityID) (\(.Severity | ascii_downcase)): \(.PkgName) \(.InstalledVersion), fixed in \(.FixedVersion)"' \
  "$workspace/report.json" | sort -u > "$findings"
cat "$findings"
exit "$status"
