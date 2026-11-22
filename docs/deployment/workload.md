# Server v1 release workload

The workload exercises the [approved resource and reliability targets](../proposals/server-v1/requirements.md#supported-environment-and-proposed-targets) over HTTPS and WSS. Use an isolated Linux system with two vCPUs, 4 GiB of memory and SSD backing for release measurements. Node.js 24, Docker Compose and OpenSSL are required. Use a matching source checkout and record the host and storage details alongside the results.

```sh
npm ci
bash deploy/workload/run.sh quick /path/to/quick.json
bash deploy/workload/run.sh release /path/to/release.json
```

The runner creates its own databases, Compose projects, HTTPS proxy and provider fixture. It keeps ten display connections active and provisions five simulated providers, one hundred resources per provider, and ten bound widgets per display. The simulated providers offer ten updates per second while healthy. The driver sends eight reads and two saves per second and measures a separate 100-widget publication. It pauses one additional socket to exercise slow-client handling.

The release run lasts eight hours and reports a settled 30-minute window for HTTP latency. It keeps one provider offline for two hours and verifies reads and authorized commands through an unaffected provider. It reconnects all ten displays in bursts, including after a database restart. It samples application and PostgreSQL resident memory, connection counts, CPU, and queue depth. The PostgreSQL reading sums resident memory across its processes and counts shared pages conservatively. Projection timing uses the server observation acceptance time and the client receipt time. The driver records clock-offset bounds from timestamp requests to the fixture on the Docker host and uses the upper bound when calculating projection latency.

The driver records the Docker host and client separately. To use a separate client, point Docker at the disposable Linux test daemon. Make the source checkout and `TMPDIR` available at the same paths on both systems, and forward the disposable loopback HTTP ports to the client with the same port numbers. The Docker host must still satisfy the reference CPU and memory limits.

A client scheduling delay over 1.5 seconds records the missed request slots and fails the offered-rate gate. The run skips the elapsed slots and keeps collecting independent workload and recovery evidence.

Scheduled saves for the same display wait for the latest draft version before sending. That wait counts toward client-observed save latency and is also reported as `saveQueue`. Waiting saves count toward the same 64-request in-flight limit as other requests. The offered-rate gate requires the runner to send every scheduled request.

After the workload prepares the recovery fixture, the runner backs it up and times an independent restore, including when a workload threshold fails. It verifies revoked old access, same revision recovery, and re-enrollment of a fixture integration. The results report the actual compressed archive size. The runner exits with a failure if either check fails. The short run uses the full topology and shorter delays to check the test harness.

Set `HAKU_WORKLOAD_TEST_IMAGE` and `HAKU_WORKLOAD_TEST_POSTGRES_IMAGE` to the exact local candidate images to validate those artifacts. Leave both unset to build from the checkout. Results include the Git revision and both image IDs. The main JSON records the verdict and percentile summaries, the adjacent `.samples.ndjson` records raw measurements and resource samples, and `.restore.json` records archive size, digest, restoration time, and its verdict.
