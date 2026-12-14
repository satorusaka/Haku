# Extension runtime spike (HAK-87)

Throwaway code for the [Haku Extension Runtime](https://linear.app/haku-displays/project/haku-extension-runtime-a1b918182e05) project. It is not part of any workspace and must not merge to main.

It runs extension modules in QuickJS compiled to WebAssembly (quickjs-emscripten 0.32.0, sync release variant). There is one permissioned Node child process per extension, and a broker in the parent handles every network request.

```sh
npm install
node build.mjs   # bundle modules/*/runtime.mjs into dist/
node spike.mjs   # run everything and print the measurements as JSON
```

| File | What it is |
| --- | --- |
| `runner.mjs` | The child process. It loads QuickJS with a capped WebAssembly memory, a stack limit and a CPU interrupt, adds the `ctx` prelude, and runs `catalog`, `refresh` and `invoke` calls. It never holds secret values. |
| `host.mjs` | The server side. It starts runners with `--permission`, an empty environment and read access to this folder only. Its broker checks public hosts, Owner-typed local devices, certificate fingerprints, secret handles, the cookie jar and the limits. |
| `modules/sgbus` | SG bus arrivals as a runtime module. `board.mjs` is copied unchanged from haku-sg-bus-arrivals e997ef2. `runtime.mjs` (about 80 lines) replaces `lta.mjs` and `server.mjs` (about 300). |
| `modules/beszel` | A Beszel hub on the LAN. It logs in with a password (a secret handle inside a JSON body), uses a session token, and talks HTTPS with a self-signed certificate. |
| `modules/hostile` | Escape and abuse attempts. |
| `fixtures/` | A fake LTA DataMall at realistic dataset sizes (5,100 stops, 26,000 route rows, 700 services) and a fake Beszel hub with self-signed certificates. |

## Results (14 December 2026, 4-core cloud container, Node 22)

| Measure | Result |
| --- | --- |
| Runner startup (spawn, WebAssembly, module load) | 47 to 52 ms. Module load takes about 10 ms of CPU. |
| Runner memory | About 53 MB idle, 66 to 86 MB once working. Five runners took 68 to 74 MB each. Node flags (semi-space, single-threaded) didn't change this. Almost all of it is Node's own baseline: QuickJS used under 1 MB. |
| Bus catalog, cold | 72 LTA requests (7.4 MB). 230 to 240 ms of QuickJS CPU (430 ms for the whole process), 510 to 540 ms wall. |
| Bus catalog, from the store after a restart | 0 LTA requests, 12 to 15 ms CPU. The trimmed timetable takes 300 KB of storage. |
| Bus refresh, 1 stop | About 5 ms CPU, 8 ms wall. |
| Bus refresh, 20 stops | About 21 ms CPU, 25 to 56 ms wall. |
| Beszel catalog and refresh | 3 ms and 1 ms CPU. Password login and token reuse work. |

The async bridge works as a promise bridge on the sync variant: host calls return QuickJS promises, and the runner runs pending jobs when the broker answers. The asyncify build isn't needed.

### Security checks (all pass after the fixes below)

- **Globals:** the sandbox has no `process`, `fetch`, `WebSocket`, `WebAssembly`, `std`/`os`, `Atomics`, `SharedArrayBuffer` or `import()`, and the host object is hidden.
- **Hosts:** an undeclared host, IP literals (including metadata and `[::1]`), plain http to a public host, another port, `file:` URLs, credentials in URLs, DNS that resolves to a private address, and another port on the local device are all refused.
- **Secrets:** handles sent to a host outside `sendTo` are refused, whether they sit in the query or the body. Forged handles are refused. No secret value ever reached the runner process.
- **Redirects** come back to the module unfollowed (302).
- **Certificates:** a self-signed certificate works only when its fingerprint is trusted. An untrusted or different certificate is refused, and the error carries the fingerprint for Studio to show.
- **Limits:** an infinite loop is interrupted at 250 ms of CPU, and the runner keeps working. A memory bomb stops at the cap ("out of memory"). Deep recursion fails with "stack overflow". A hung call times out on the wall clock. Oversized results and storage beyond the quota are refused.
- **The runner process itself:** reading outside its folder, writing files and spawning processes all fail with `ERR_ACCESS_DENIED`, and its environment is empty.

### Findings that change the plan

1. **QuickJS's own memory limit did not hold.** A module grew to 2 GB (the WebAssembly maximum) before failing. The fix is to cap the WebAssembly memory itself (`newVariant(variant, { wasmMemory })`, 48 MB here). With the cap, the bomb fails at about 43 MB. WebAssembly memory never shrinks, so restart a runner after an out-of-memory error.
2. **Deep recursion could overflow Node's stack before QuickJS's own check fired.** That broke the runner outside the sandbox. A 192 KB QuickJS stack limit makes QuickJS fail first. Restart a runner after any runner-level error.
3. **Secret handles in URLs get percent-encoded** by URL parsing. The broker has to decode them before substituting, and then encode the value it puts in.
4. **The CPU budget needs two sizes.** A cold bus catalog takes about 240 ms here, right at the planned 250 ms, and a Raspberry Pi class machine would be roughly three to four times slower. Proposal: 2 s of CPU for `catalog`, 250 ms for `refresh` and `invoke`.
5. **The planned rate limit was too low.** At 60 requests a minute with a 120 burst, the daily timetable load plus the first 20-stop refresh refused 62 requests. Proposal: 600 a minute with a 300 burst per extension, and show the counts on the status page.
6. **Memory per runner is about 55 to 85 MB, not 30 to 40 MB.** That's Node's baseline. Ten extensions would use about 0.6 to 0.8 GB. That's acceptable on the reference host but heavy on a 2 GB Pi. If it matters, a later option is a smaller runner binary (for example wasmtime hosting the same QuickJS WebAssembly) rather than sharing a process.

### Not covered

- Raspberry Pi class measurements. These numbers come from a cloud container; the Pi figures above are estimates.
- WebSocket, MQTT, TCP and UDP (milestone 2), images, OAuth.
- Node 24, which the server image uses. The permission flags behave the same on Node 22.
- Real LTA and real Beszel. The container can't reach them, so the fixtures mimic their APIs and sizes.
