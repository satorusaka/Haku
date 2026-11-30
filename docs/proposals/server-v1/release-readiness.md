# Haku Server v1 release readiness

RC.2 passed the full eight-hour workload and recovery qualification on the reference ARM64 host. The separate driver dispatched all 288,000 scheduled requests with zero errors. The authorized live Home Assistant acceptance also passed. Stable publication requires Owner approval.

## Candidate

`v1.0.0-rc.2` uses source commit `2095410ab0fd45bd6f2c1dd777ecb00960c2bc23`. Two independent builds matched all four OCI manifests and config digests. Each passed native amd64 and arm64 image scans and the Compose rehearsal against its own extracted archives. [Primary build](https://github.com/satorusaka/Haku/actions/runs/44881069197) · [Independent rebuild](https://github.com/satorusaka/Haku/actions/runs/44881174873) · [Candidate verification guide](../../deployment/candidate.md)

| Architecture | Image | OCI manifest digest |
| --- | --- | --- |
| Linux amd64 | Haku | `sha256:bd862ca9e4178bf6bb211563e11ae12b306da4e4447b705a3bc21d4d6c05c64f` |
| Linux amd64 | PostgreSQL | `sha256:e8c0ba7f3a78dcc3a10e763eed45c640b64bbabbf6cd166a703db7ccd8ffe769` |
| Linux arm64 | Haku | `sha256:b70c5ee7e71972abbd3d43890a0012d993d0d6a732efd26a24a19efcb8ad1cdb` |
| Linux arm64 | PostgreSQL | `sha256:10db9b7e3489aee7439bc074e1cdc218ec254d27ecfba3e5b11070be000e45d0` |

### RC.1 build history

RC.1 used `35d43f09ed154ae3bc7dd792b83455830ce1c7fe`. Its independent rebuild matched the Haku server images on both architectures. An archive comparison traced the differing ARM64 PostgreSQL image digest to the timestamped package installation log. The RC.2 source change removes that log from the shipped layer. [RC.1 artifacts](https://github.com/satorusaka/Haku/actions/runs/44878868996) · [Independent RC.1 rebuild](https://github.com/satorusaka/Haku/actions/runs/44879927855) · [PostgreSQL change](https://github.com/satorusaka/Haku/pull/84)

The first workload used ARM64 Haku digest `sha256:0e52f66403ea4c57a001670dd47d30f4cbea474a420feff20b7760e412fd5289` and PostgreSQL digest `sha256:1d14cdfd0c2782f0279b9c1c18d53cd66f75ab695eda1ddea4c266458a2441b6`.

## Product and delivery evidence

| Requirement | Implemented behavior and evidence |
| --- | --- |
| R1 and B2 | Local Owner setup and host recovery, Editor invitations, scoped memberships, revocable sessions and optional linked OIDC. The PostgreSQL suite checks invitation races, recovery, expiry and the simulated OIDC callback. |
| R2 and B2–B3 | Space-scoped display ownership, server-wide resources and independent paired-device credentials. PostgreSQL tests check cross-Space reads, cross-Space Editor publication and resource disablement. |
| R3 and B3/B6 | Stable kiosk URLs, one-time pairing and replacement, version-checked drafts, immutable publications and revision-aware offline reopening. Linux Chromium exercises Editor publishing, pairing, the published layout, offline reopening with controls disabled, reconnection and cache removal on revocation. |
| R4 and B4/B6 | Multiple external adapters, built-in Home Assistant, typed resources and command outcomes. Adapter protocol tests and the Compose external sensor verify lifecycle and catalog identity. The fixture verifies scoped updates and approved commands. Live Home Assistant acceptance verified the approved control and restoration of the original state. |
| R5 and B5 | Owner installation of declarative widget packages and exact control grants. PostgreSQL exercises cross-Space activation, rollback, incompatible updates, control revocation and reference retention. |
| R6 and B6 | Owner-enabled navigation rules with revision, Space and resource boundaries. PostgreSQL checks bounded evaluation and safe expiry. Chromium verifies navigation, manual acknowledgement and return from a Context intent. |
| R7 and B1/B7 | Native Linux Compose, pinned image inputs, separate database roles, migrations, diagnosis, Owner password recovery and isolated restoration. The reference deployment exercises failed migration rollback, a synthetic v1-forward upgrade and re-enrollment after restore. The final eight-hour workload and timed isolated restore passed on RC.2. |
| R8 and B7 | Matched Studio and Display Runtime are packaged together. V1 initializes in a separate Compose project with a fresh database. The preview has its own [versioned setup and image](https://github.com/satorusaka/Haku/releases/tag/v0.1.0-preview.1). The [preview recovery rehearsal](https://linear.app/haku-displays/issue/HAK-28/exercise-compose-upgrade-and-backup-restoration#comment-341253d8-1761-4a8d-ae8c-ac638759b817) verified retained publications, sign-in, re-pairing and access invalidation from a protected archive in a separate volume. |

## Security and operations

The [authorization and threat model](security.md) is the policy for the signed-in Owner and Editor, paired display and adapter. The PostgreSQL suite maps all v1 operations to OpenAPI and verifies wrong-actor and wrong-Origin requests. WebSocket tests exercise the subprotocol, invalid credentials, authorized revision state and revoked pairings. Build verification checks module boundaries. Compose inspects actual role grants and tests that fixture passwords and provider credentials stay out of logs and database exports.

The initial Debian-based scans found high and critical dependencies. The patched images use pinned Alpine bases, a fixed XML package, and a native PostgreSQL privilege helper. The archived RC.2 images passed the high and critical scan on both architectures. The artifacts include the Trivy results and vulnerability database metadata. [Exact RC.2 scans](https://github.com/satorusaka/Haku/actions/runs/44881069197)

Haku uses one app process with one PostgreSQL database and a reverse proxy on the owner’s host. Diagnose failures with the health routes, Owner diagnostics, structured local logs and Owner audit history. Limit log access to operators because setup uses a short-lived console code. Keep the archive and encryption key in protected separate backup locations. Protect live state and approvals through the documented [recovery procedure](../../deployment/operations.md#backup-and-restore).

## Qualification evidence

| Gate | Status |
| --- | --- |
| Exact-commit build, PostgreSQL, OpenAPI and actor tests | RC.2 passed OpenAPI validation and all 59 tests with zero skips. [RC.2 contract suite](https://github.com/satorusaka/Haku/actions/runs/45038345193) |
| Exact-commit Compose on amd64 and arm64, with Chromium Studio and kiosk coverage on amd64 | RC.2 passed the native Compose checks on both architectures and the amd64 Chromium reference-client rehearsal. [RC.2 deployment suite](https://github.com/satorusaka/Haku/actions/runs/45038345076) |
| Native artifact builds, scoped security scans and deployment from the scanned images | Passed on both architectures for the archived RC.2 images. [Candidate artifacts](https://github.com/satorusaka/Haku/actions/runs/44881069197) |
| Packaged RC.2 clients in local Chrome | Passed setup rendering over isolated HTTPS and one-time display pairing on the archived ARM64 server. [Browser preflight](https://linear.app/haku-displays/issue/HAK-71#comment-c218a129-08af-4e03-924e-5fcceb94c0d6) |
| Settled 30-minute measurements, two-hour provider outage, eight-hour resource checks and timed isolated restoration | Passed on the exact RC.2 images. The separate driver sent all 18,000 settled requests, recorded 480 resource samples, and restored the separate archive in 11.289 s. [Workload evidence](https://linear.app/haku-displays/issue/HAK-77) |
| Strict runner delivery and error checks across all eight hours | Passed with all 288,000 requests dispatched and zero errors. The trial history below records skipped saves and scheduler stalls with the earlier shared-host driver. [Workload evidence](https://linear.app/haku-displays/issue/HAK-77) |
| Actual Home Assistant control and restoration of the starting state | Passed through the packaged RC.2 Display Runtime. The authorized light went on → off → on, and Home Assistant independently confirmed the restored state after the test stack was shut down. [Live acceptance](https://linear.app/haku-displays/issue/HAK-71) |
| Stable publication | Owner approval pending. |

## Workload baseline

The exact ARM64 candidate completed the short rehearsal on an isolated Debian 12 Linux VM with 2 vCPUs, 4 GiB allocated RAM and SSD backing. The driver offered 451 requests over 45 seconds with zero errors. The same images restored a 239,796-byte archive in 11.071 seconds and verified the published revision, rejected old access, and re-enrolled a test provider.

| Sample | p95 |
| --- | --- |
| Mixed reads | 17.06 ms |
| Draft saves | 20.83 ms |
| 100-widget publication | 14.75 ms |
| Provider projection | 46 ms |
| Ten-display reconnect | 132.23 ms |

The sustained RC.1 run started at 07:17 UTC on 21 November 2026 and stopped after 2 h 7 min. The driver reported eight in-flight-budget errors and stopped after its scheduler fell more than 1.5 s behind. The underlying scheduling delay remains undetermined. Slow draft responses coincided with the first seven missed requests. PostgreSQL's logged checkpoints fell outside those intervals. [Workload investigation](https://linear.app/haku-displays/issue/HAK-77/measure-v1-performance-provider-outage-and-restore-gates#comment-c3f6c670-3189-47f2-9ab4-828c041e5b34)

The outage gate passed after 7,200 seconds offline, 239 successful checks of an unaffected display and its controls, and 19.37 s to recover the affected provider. The 30 publications had a p95 of 22.8 ms. Partial readings reached 305.7 MiB app RSS, 310.5 MiB PostgreSQL RSS, and nine application connections. The run stopped before the settled window, full resource sample, database restart, and timed restore. Its report lists those gates as failed or incomplete.

### RC.2 qualification

On the same reference VM, the checksum-verified RC.2 ARM64 images completed all 450 scheduled requests over 45 seconds with zero errors. The p95 measurements were 23.2 ms for reads, 28.95 ms for saves, 20.87 ms for publication, 52 ms for projection, and 148.18 ms for reconnect. The isolated restore took 11.213 s for a 239,660-byte archive.

A separate rehearsal paused the test driver for two seconds and reproduced a 1.93 s scheduling delay. The runner offered 431 of 450 requests and reported all 19 missed slots. It returned exit status 1 and completed the independent isolated restore in 11.131 s.

The eight-hour run began at 14:18 UTC on 21 November 2026. It used the listed RC.2 ARM64 image digests and the workload runner from commit `2f4015633d06260d10bf03a40a07ff1f04921805`. The client completed all 18,000 scheduled requests in the settled window. Two saves were skipped later at approximately 6 h 40 min because their previous saves took more than the 500 ms spacing between slots for the same display. Haku logged successful responses in those intervals, with the preceding saves taking 649.62 ms and 597.29 ms. The underlying tail latency is undetermined. The runner dispatched 287,998 of 288,000 requested operations and exited with status 1. Its offered-rate and zero-error gates failed.

| Service gate | Observed | Limit |
| --- | --- | --- |
| Settled read p95 | 19.04 ms | 200 ms |
| Settled draft save p95 | 19.69 ms | 350 ms |
| 100-widget publication p95 | 24.89 ms | 750 ms |
| Provider projection p95 | 50 ms | 500 ms |
| Display reconnect p95 | 160.05 ms | 5 s |
| Haku RSS | 308.4 MiB | 512 MiB |
| PostgreSQL RSS | 321.1 MiB | 1 GiB |
| App database connections | 9 | 16 |
| Isolated restore | 292,023 bytes in 11.228 s | 1 GiB in 30 min |

The provider recovered in 14.18 s after a two-hour outage with 240 successful unaffected control checks. The database became ready in 1.134 s after restart, and the ten displays each loaded an authoritative snapshot. The restore passed with old access revoked and the original publication recovered. Raw measurements and both verdicts are attached to HAK-77.

### RC.2 rerun with queued saves

The updated runner from commit `41a7a8baf2612dbcfbd52954963c077108ba227b` includes time spent waiting for prior draft versions in its save latency. In a separate rehearsal, a PostgreSQL lock caused one save to wait 666.81 ms for an earlier version. All 450 requests completed, and the independent restore took 11.177 s.

The eight-hour rerun on the same RC.2 images recorded six waits for prior draft versions. It completed all 14,400 reads and 3,600 saves in the required settled window. Every dispatched workload request completed successfully. The two missed batches came from client scheduling delays of 1,896 ms and 1,549 ms at about 4 h 26 min and 7 h 26 min. The cause of the stalls remains undetermined. The strict runner verdict remained `passed: false` with exit status 1.

| Service gate | Rerun result |
| --- | --- |
| Settled read / draft save p95 | 19.12 ms / 19.83 ms |
| 100-widget publication p95 | 26.67 ms |
| Provider projection p95 | 49 ms |
| Display reconnect p95 | 177.58 ms |
| Peak Haku / PostgreSQL RSS | 301.4 MiB / 324.7 MiB |
| Peak app database connections | 9 |
| Provider outage and recovery | 7,200 s of outage, 239 successful unaffected checks, 4.03 s to recover |
| Database restart | Ready in 1.185 s, followed by ten authoritative display snapshots |
| Isolated restore | 292,716 bytes in 11.25 s, with prior access revoked and the original publication recovered |

The [workload issue](https://linear.app/haku-displays/issue/HAK-77) contains the raw percentiles, resource and queue samples, restore verdict, and timestamped scheduling errors from both eight-hour runs.

### RC.2 qualification with a separate client

The final run used commit `54bb011685fe93486e4830eeae6444a2551f37af` for the workload driver and the same archived RC.2 application and PostgreSQL images. It started at 07:12 UTC on 22 November 2026. The test server was the isolated Debian 12 ARM64 VM with kernel `6.1.0-56-cloud-arm64`, two vCPUs, 4 GiB allocated RAM and SSD backing. An ARM64 Mac process ran the driver with Node `24.22.3`. The VM and client shared the physical Mac. The driver measured clock-offset bounds of −31 ms to 6 ms across 480 samples and used the upper bound to calculate projection latency.

The short rehearsal sent all 450 requests. A separate rehearsal paused the disposable Haku process for 1.8 s. It still sent all 450 requests and completed the restore. The delayed reads and saves remained in the latency samples. The full run sent all 288,000 requests with zero errors, including all 18,000 in the required settled window. It waited for earlier draft versions 34 times and recorded those waits in the load results.

| Service gate | Final result |
| --- | --- |
| Settled read / draft save p95 | 15.00 ms / 16.80 ms |
| 100-widget publication p95 | 19.19 ms |
| Provider projection p95 | 47 ms |
| Display reconnect p95 | 181.96 ms |
| Peak Haku / PostgreSQL RSS | 305.1 MiB / 323.6 MiB |
| Peak app database connections | 9 |
| Provider outage and recovery | 7,200 s of outage, 241 successful unaffected checks, 9.33 s to recover |
| Database restart | Ready in 1.442 s, followed by ten authoritative display snapshots |
| Isolated restore | 292,274 bytes in 11.289 s, with prior access revoked and the original publication recovered |

Both the workload and restore verdicts passed with exit status `0`. The deliberately slow client stayed connected, and sampled pending command and rule counts stayed at zero. The final result, raw percentiles, clock and resource traces, and restore digest are attached to [HAK-77](https://linear.app/haku-displays/issue/HAK-77).

## Live Home Assistant acceptance

On 22 November 2026, the authorized rehearsal used the archived RC.2 ARM64 Haku and PostgreSQL images, a disposable Compose project and a temporary Chromium profile over local HTTPS. The Home Assistant registry identified Living Room Front as a single enabled ZHA on/off device. The rehearsal bound only that light to the paired display.

The paired display initially showed the light as on with control disabled. After the Owner approved the exact grant, the browser sent one off command and confirmed the resulting Home Assistant state. It then sent one on command to restore the starting state. The browser and Home Assistant both showed on. After the grant was removed and the disposable project was shut down, an independent Home Assistant read again reported on with the original power mode. [Acceptance record](https://linear.app/haku-displays/issue/HAK-71)

## Remaining operational risks

- The reference UI serves the built-in Light renderer. Custom packages remain available through the v1 API and display as read-only labels in the reference kiosk. The separate UI work covers expanded package rendering and authoring.
- Home Assistant checks the expected entity identity immediately before it submits an approved command. A provider-side registry change between lookup and execution can still affect the outcome. If acknowledgment is lost after dispatch, Haku surfaces an unknown result and waits for fresh provider state.
- A paired browser can retain data already served while it is offline. It disables control until the current authorized projection is available. If its credential is revoked, the browser clears the cached publication after it reconnects.
- The supported design is a single household and one active app instance. Recovery after storage loss depends on the last completed off-host backup.
