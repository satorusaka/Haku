# ADR-041 · Sandboxed extension code

**Status** · Proposed on 14 December 2026. Future work, not scheduled. Amends the "no third-party server code" rule of [ADR-016](ADR-016-v1-extensions.md) for one bounded case and adds a code-runner process to [ADR-014](ADR-014-v1-server-architecture.md). Keeps the adapter protocol and the widget formats, including the planned widget SDK v3.

## Context

An extension can ship only declarative files today: widgets, capability definitions, adapter settings, and one read-only HTTP JSON connector ([extension packages](../sdk/extensions.md)). Anything that has to compute needs an external adapter: a separate service that the Owner builds, runs and keeps up to date, speaking `haku.adapter.v1` ([adapter protocol](../proposals/server-v1/realtime.md#external-adapters)). ADR-016 chose that on purpose. Code imported into the server would couple updates to Haku and get the server's whole authority.

The Singapore bus arrivals extension ([satorusaka/haku-sg-bus-arrivals](https://github.com/satorusaka/haku-sg-bus-arrivals)) shows the cost. Its widget and capability install from GitHub in a minute, but the board stays empty until the Owner also builds its adapter image, adds a Compose service, sets `HAKU_V1_PRIVATE_ADAPTER_HOSTS`, and adds the connection in Studio. The adapter is about 440 lines and does four things the declarative connector can't:

- sends a custom header (`AccountKey`) with the household's own key,
- pages through datasets 500 rows at a time and caches them for a day,
- joins stops, routes and services, then picks the 20 stops nearest the household,
- maps each stop's arrivals into a rich capability report (`satorusaka.sgbus.arrivals.v1`), polling every 30 seconds.

Most useful third-party integrations look like this: a small amount of glue between one or two public HTTPS APIs and a capability. Making each one a container shuts out most households.

## Decision

Let an extension release ship one small **runtime module**: a single bundled JavaScript file that Haku runs in a sandbox it controls. The module behaves as an in-process adapter. It can reach only the HTTPS hosts its manifest declares, sees secrets only as opaque handles, gets the household location only if the Owner allowed it, and runs under hard CPU, memory, storage and rate limits. The Owner consents to those permissions on install and again whenever an update widens them. External adapters stay the answer for anything that needs the LAN, a long-lived socket, or more than the sandbox gives.

### Threat model

The runtime module is untrusted. Treat every release as if its author, or whoever takes over the repository, is hostile. Haku pins releases by tag, commit and digest ([GitHub layout and verification](../sdk/extensions.md#github-layout-and-verification)), so a hostile update still needs the Owner to install it, but a widened update is a real path.

| Threat | Mitigation |
| --- | --- |
| Reading the database, the master key, other integrations' credentials or files | The module runs in a separate runner process that holds no database credentials, no key file and no file system access beyond its own read-only code. Inside it, the module runs in a WebAssembly JavaScript engine with no host APIs except the ones below. |
| Reaching Home Assistant, Postgres, the Docker network, the router or cloud metadata (SSRF) | The module has no sockets. Every request goes through a fetch broker in the server that allows only `https://` to a declared host on port 443, resolves DNS itself, refuses private, loopback, link-local and metadata addresses, pins the checked address, validates TLS and refuses redirects to undeclared hosts. The same policy as the HTTP JSON connector, minus LAN targets. |
| Leaking the household's API key to another host | Secrets never enter the sandbox. The module asks for `secret("accountKey")` and gets a handle; the broker substitutes the value only into a header or query parameter of a request to a host the manifest pairs with that setting. |
| Leaking the household's location | Location is a separate permission, `coarse` (rounded to 0.01°, about 1 km) or `precise`, shown at consent. It can still reach the declared hosts, and consent says so. |
| Infinite loops, memory bombs, huge responses, request storms | Per-call CPU and wall-clock deadlines, a fixed heap, response and storage caps, per-extension request rate limits, and a breaker that pauses the module after repeated failures. |
| Bad or oversized reports | Output goes through the same path as adapter frames: catalog limits, capability schema validation, the 64 KB report cap, `rejectedReports`. |
| A sandbox escape | Defence in depth: an escape from the engine lands in a runner process with no secrets, no database and no network except the broker channel, which checks the extension identity the server assigned to that process. One runner process per extension, so an escape can't act as another extension. |
| Spectre-style timing attacks | No `SharedArrayBuffer`, no threads, coarse `Date.now()` and no `performance.now()`. The runner holds no secrets to read. |
| Supply chain inside the bundle | Out of scope for Haku to verify. The consent screen names the repository and commit; an optional catalog "reviewed" badge can come later. |

Out of scope, as today: a compromised host, reverse proxy or Haku image, and anything an external adapter does with what its operator gives it.

### The sandbox

**Choice: QuickJS compiled to WebAssembly, one runner child process per enabled extension.**

The server starts each runner with Node's permission model (`--permission`, no file system writes, no child processes, no workers, no native addons) and talks to it over an IPC channel. Inside the runner, the module runs in a QuickJS WebAssembly instance ([quickjs-emscripten](https://github.com/justjake/quickjs-emscripten)) with a memory limit and an interrupt handler for the CPU budget. Starting numbers to validate in the spike: 32 MiB heap, 250 ms CPU and 15 s wall time per call, about 30 to 40 MiB per runner process, at most 8 runtime extensions per server.

| Option | For | Against |
| --- | --- | --- |
| **QuickJS in WebAssembly (chosen)** | Two boundaries: the QuickJS object model, then the V8 WebAssembly sandbox. Exact memory limit and interruptible CPU. No native addon, so it builds on Alpine and survives Node majors. The host API is only what we pass in. Same engine for Studio's dev runner and CI. | Interpreted, roughly 20 to 50 times slower than V8 JIT. Fine for polling glue, not for heavy parsing. ES2023 without Node or Web APIs, so authors bundle and polyfill. Async host calls need the asyncified build or a promise bridge. |
| [isolated-vm](https://github.com/laverdet/isolated-vm) | Real V8 isolates with memory limits; fast. | In maintenance mode by its author. Native addon tied to each Node major. Same process as the server: one V8 bug reaches everything. CPU limits only by wall time. |
| [workerd](https://github.com/cloudflare/workerd) sidecar | Workers API (fetch, bindings), fast, well built, capability-based config. | Its README says it is "not a hardened sandbox" and asks for a VM around possibly-malicious code. A large extra binary and container per install, which is what we are trying to remove. Worth revisiting as an opt-in runner for heavier extensions. |
| Node `vm`, SES or Hardened JS in process | Simple. | `vm` is not a security boundary. SES gives object-capability safety but no memory or CPU limits, and shares the server's process. |
| Deno subprocess with `--allow-net=<hosts>` | Good permission flags, fast. | A second runtime to ship and patch; its net allowlist doesn't cover secret substitution or our address policy. |
| WebAssembly components (WASI 0.2, wasmtime or jco) | Any language, strong isolation, typed interface. | Tooling for authors is still heavy. Good second format once the host API is stable: keep the API shaped so it maps to a WIT world. |
| Richer declarative connector (headers, paging, a mapping language) | No code at all. | The bus case needs joins, distance sorting and caching; a mapping language that can do that is a worse programming language with the same review problem. Still worth adding custom headers to the connector on its own. |

The runner is a process boundary, so a later phase can move it to its own container (no network except to the server) without changing the module API.

### The module API

The module is an ES module that exports handlers. Haku calls them; the module never runs a loop of its own. That keeps every call bounded and lets Haku decide when to spend budget.

```ts
export default defineRuntime({
  // Once per start and whenever settings, household or release change. Returns the catalog.
  async catalog(ctx) { return [{ key: '83139', label: 'Opp Blk 3', capabilities: ['satorusaka.sgbus.arrivals.v1'], order: 0 }] },
  // On the declared interval, only for keys that an active publication binds.
  async refresh(ctx, keys) { return keys.map(key => ({ key, capability: '…', value: { … } })) },
  // Optional: a typed action from a display command.
  async invoke(ctx, { key, capability, action, args }) { return 'accepted' },
})
```

`ctx` holds the whole host surface:

- `ctx.fetch(url, init)`: the broker. Methods GET, POST, PUT, PATCH, DELETE. Up to 4 in flight, a per-extension rate (start at 60 a minute), 2 MiB per response, 10 s each. Header values may contain secret handles.
- `ctx.secret(key)`: a handle for a secret setting, usable only in `fetch` headers or query to that setting's declared hosts. `ctx.settings` holds the non-secret settings as plain values.
- `ctx.household`: `{ latitude, longitude, timeZone }` at the granted precision, or null.
- `ctx.store`: a small key-value store (`get`, `set`, `delete`) in the database, with a quota from the manifest (default 1 MiB, at most 16 MiB). For caches like the day's bus stop list. Cleared on uninstall.
- `ctx.log(level, message)`: bounded, redacted, shown on the integration page.
- `ctx.now()`: the time, rounded to the second.

Haku turns the results into adapter frames inside the server: a catalog snapshot, observations, results. From that point everything is the existing adapter path. Resource IDs, Space shares, publishing, staleness after 60 s without a report, command settlement and schema checks don't change. `refresh` runs only for bound keys, so a household that shows one bus stop polls one stop.

### Manifest and permissions

A `runtime` block in `haku-extension.json` declares the module and every permission. It replaces `adapter` for runtime extensions; an extension can still declare `adapter` too, for operators who prefer their own container.

```json
"runtime": {
  "api": 1,
  "module": { "path": "release/runtime.js", "sha256": "…" },
  "refreshSeconds": 30,
  "network": [
    { "host": "datamall2.mytransport.sg", "purpose": "Bus arrival times, stops and routes" }
  ],
  "household": "precise",
  "settings": [
    { "key": "accountKey", "label": "LTA account key", "secret": true, "sendTo": ["datamall2.mytransport.sg"] }
  ],
  "storageBytes": 4194304,
  "actions": false
}
```

- `network` lists at most 4 exact host names (no wildcards, no IP literals, no ports), each with a purpose shown at consent.
- `settings` follows the adapter settings rules; a secret setting must name `sendTo` hosts from `network`.
- `household` is `none`, `coarse` or `precise`.
- `refreshSeconds` is at least 15. The Owner can make it slower, not faster.
- `actions: true` is needed before Haku calls `invoke`, and the capability must define actions. The existing integration write policy still applies.
- The module is at most 1 MiB. Haku checks its digest like any artifact.

A permission is any of: a host, a secret's destination, the location precision, the storage quota, actions. An update that adds or widens one needs the Owner to consent again before it activates; until then the old release keeps running. Narrowing applies without asking.

### Secrets and the household location

Settings are stored as ADR-016's adapter settings are: sealed with the connection-credential cipher, returned to Studio only as "set". The difference is where they're used. For an external adapter, Haku sends values in `hello`. For a runtime module, values stay in the server; the runner holds handles. The broker refuses a request that puts a handle anywhere but a header or query parameter, or sends it to a host outside its `sendTo`. Request and response logs never include header values or query strings.

Location follows the same rule as `adapter.household`: sent only when granted, and a change restarts the module so `catalog` runs again.

### Fit with the adapter protocol and widget SDK v3

- **Adapter protocol.** Unchanged. A runtime module is a third connection kind beside Home Assistant and external adapters, with the same internal interface. A connection is created for the extension when the Owner enables its runtime; there is no endpoint or token.
- **Capabilities.** Unchanged. A module may report only the standard capabilities and its own extension's, as a linked external adapter can.
- **Widget SDK v3** (Linear project "Haku Widget Framework"). Widgets stay declarative; a module never draws anything and never ships UI. It produces capability reports, which v3 widgets bind like any other. Bounded history (doc 16) and render budgets (doc 18) apply to its reports as they do to adapters. Validation passes (doc 13) gain a manifest check for `runtime` with the same diagnostic codes in CLI, Studio and server. Because v3 is a clean break (doc 12), `runtime` should land in the v3 extension manifest only, with no format 1 reader.
- **Tooling.** The SDK CLI gets `haku runtime dev`: the same QuickJS sandbox and broker locally, with recorded fixtures, so authors see budget hits and refused hosts before publishing. CI uses the same runner.

### Studio

- **Install preview.** A "Runs on your Haku server" section under the widgets and capabilities: each host and its purpose, "Uses your household's location (precise)", each setting and where it is sent, storage, refresh interval, and whether it can control devices. The confirm button reads "Install and allow". The repository, tag and commit stay visible, as today.
- **Update preview.** Shows only what changed, with widened permissions first ("Now also contacts api.example.com"). A widened update needs "Update and allow"; the current release keeps running until then.
- **Integration page.** Status (running, paused, failing), last refresh, calls and fetches in the last hour, budget hits, refused requests by host, recent log lines, and the settings form. A Pause switch stops the runner without uninstalling.
- **Server kill switch.** `HAKU_V1_EXTENSION_RUNTIME=off` disables all runtime modules for operators who want the ADR-016 rule back.

## Milestones

1. **Spike** (about a week). QuickJS WebAssembly in a permissioned child process, a broker, and a port of the bus adapter's `lta.mjs` and `board.mjs`. Measure startup, memory per runner and CPU per refresh on the reference host and a Raspberry Pi class machine. Decide the async bridge and the budgets. Exit: the bus board refreshes for one stop inside the budgets.
2. **Read-only runtime.** `runtime` manifest validation, runner lifecycle, `catalog` and `refresh`, fetch broker with hosts and secret handles, household permission, schema checks, rate limits and the breaker, integration page status, the kill switch. Owner consent in the install preview.
3. **Storage and update consent.** `ctx.store` with quotas, the permission diff on update, re-consent before activation, Pause.
4. **Actions.** `invoke` with the integration write policy and command settlement.
5. **Author tooling.** `haku runtime dev`, SDK types, a template repository, docs in `docs/sdk`. Port `haku-sg-bus-arrivals` to a runtime module, keep its container as an option.
6. **Later, if needed.** WebAssembly components as a second module format; an opt-in runner container or workerd for heavier extensions; a catalog review badge.

Milestones 2 to 5 should follow widget SDK v3 Milestone 1, so the manifest change lands in the v3 extension format. The spike can run any time.

## Alternatives

- **Keep external adapters only.** Rejected as the only path: it is the right boundary for LAN and heavy integrations, but a container per extension keeps most households out. It stays supported.
- **A richer declarative connector.** Rejected as the main path (see the table above). Adding custom headers and paging to the HTTP JSON connector is still useful on its own.
- **Run modules in the server process.** Rejected: any engine bug would expose the database and the master key.
- **Let widgets fetch from the display.** Rejected, as in ADR-016: it bypasses the typed catalog, puts keys on every display and multiplies requests.

## Consequences

- Haku runs third-party code for the first time. Its security now depends on QuickJS, the WebAssembly sandbox and the broker. Each needs fuzzing of the host API, a sentinel-secret test across every error path, and SSRF tests against private, IPv6, DNS-rebinding and redirect cases before release.
- Haku ships and patches a JavaScript engine. QuickJS updates join the dependency update routine.
- Each running module costs a process. The per-server cap (start at 8) is a real product limit.
- Extension authors get a smaller, slower JavaScript than Node: no npm packages that need Node APIs, no sockets, no long-lived connections. Streaming APIs (MQTT, WebSockets) still need an external adapter.
- The security model in [security.md](../proposals/server-v1/security.md) gains a runtime-module row, and ADR-016's rationale gets a pointer here when this is accepted.

## Open questions for the owner

1. Is one process per extension worth its memory, or is one runner with a worker per extension enough for a home server?
2. Should location default to coarse, with precise needing the author to justify it in the manifest?
3. Should runtime extensions be limited to curated catalog entries at first, or open to any repository the Owner adds?
4. Is the cap of 8 runtime extensions per server right?
