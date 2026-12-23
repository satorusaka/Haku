# Build and verify a server v1 candidate

The [Server v1 candidate workflow](../../.github/workflows/server-v1-candidate.yml) builds from the selected commit on native Linux amd64 and arm64. A candidate run uses a version such as `v1.0.0-rc.1`. It scans the Haku image and runs the disposable Compose rehearsal against it. PostgreSQL is the official image, pinned by digest in `compose.yaml`. GitHub Actions stores the resulting archives as repository artifacts for 14 days.

Each artifact contains the image archive, SHA-256 checksums, image IDs, build metadata, scanner findings, and source revision. Verify the checksums and load the archive for your architecture into a disposable Docker host.

```sh
sha256sum -c SHA256SUMS
docker load --input haku.tar.gz
docker image inspect --format '{{.Id}}' haku:v1.0.0-rc.1
```

Compare the reported ID with its build metadata. Docker image stores can report either the config digest in `containerimage.config.digest` or the manifest digest in `containerimage.digest`. The `.image-id` file records the ID reported on the build runner. Set `HAKU_IMAGE` to the loaded tag to use the Compose reference with the candidate. Keep the candidate's exact Git checkout, configuration, and image evidence together.

To reproduce a candidate build on a native Linux runner, check out the recorded source revision and use the pinned BuildKit image specified in the workflow. The build script archives the Git source and uses the commit timestamp for the image timestamps. It sets the version and revision labels and records the resulting image and archive digests. The build requires minimum versions of the patched Alpine packages from the signed package repository.

```sh
bash deploy/build-v1-candidate.sh v1.0.0-rc.1 /path/to/new-candidate-directory
```

Use candidate artifacts for the release workload and regular Compose and client verification. The production-readiness report records which gates ran against the candidate and any remaining evidence required for stable release.
