# ADR-041 · Sandboxed extension code

**Status** · Accepted by the project owner on 14 December 2026, after the owner's decisions and the milestone 0 spike. Amended 14 December 2026: the owner chose to declare `runtime` in today's `haku-extension.json` (format 1), because widget SDK v3 Milestone 1 changed widget packages but not the extension manifest ([HAK-204](https://linear.app/haku-displays/issue/HAK-204)). Planned in the Linear project "Haku Extension Runtime" (docs 00 to 10, milestones 0 to 5). Amended 15 December 2026: the owner retired the HTTP JSON connector, so extension code is now the way an extension reads a service ([HAK-235](https://linear.app/haku-displays/issue/HAK-235), migration 0096). Amends the "no third-party server code" rule of [ADR-016](ADR-016-v1-extensions.md) for one bounded case and adds a code-runner process to [ADR-014](ADR-014-v1-server-architecture.md). Keeps the adapter protocol and the widget formats, including the planned widget SDK v3. Amended 22 December 2026 (HAK-506): implemented on main since 15 December 2026 (HAK-204 to HAK-217); the server runs one runner per enabled runtime **connection**, not per extension, and external adapters are to be retired (Linear project Provider-neutral integrations, HAK-522). Amended 21 December 2026: external adapters, which this record kept as a second path, were removed ([ADR-016 amendment](ADR-016-v1-extensions.md#amendment--external-adapters-removed-21-december-2026), HAK-522). Amended 22 December 2026 (HAK-519): the manifest key `adapter`, as written below, is now `connection`. Amended 24 December 2026 (HAK-614): two exceptions to the request rules below. With `runtime.pictures`, which the owner approves, a picture named in a report may be on any public website; Haku fetches it itself, over HTTPS, with no headers, cookies or secrets, and follows up to 5 redirects. The picture's address is chosen by the module, so it could carry what the module has read to that website; that is what the owner accepts. Links the owner saved in an `addresses` setting are also followed when they redirect. Every step is resolved and checked like the first, a public address can't lead to a private one, and a private one stays at its host.

## Context

An extension can ship only declarative files today: widgets, capability definitions, adapter settings, and one read-only HTTP JSON connector ([extension packages](../sdk/extensions.md)). Anything that has to compute needs an external adapter: a separate service that the Owner builds, runs and keeps up to date, speaking `haku.adapter.v1` ([adapter protocol](../proposals/server-v1/realtime.md#integration-providers)). ADR-016 chose that on purpose. Code imported into the server would couple updates to Haku and get the server's whole authority.

The Singapore bus arrivals extension ([satorusaka/haku-sg-bus-arrivals](https://github.com/satorusaka/haku-sg-bus-arrivals)) shows the cost. Its widget and capability install from GitHub in a minute, but the board stays empty until the Owner also builds its adapter image, adds a Compose service, sets `HAKU_V1_PRIVATE_ADAPTER_HOSTS`, and adds the connection in Studio. The adapter is about 440 lines and does four things the declarative connector can't:

- sends a custom header (`AccountKey`) with the household's own key,
- pages through datasets 500 rows at a time and caches them for a day,
- joins stops, routes and services, then picks the 20 stops nearest the household,
- maps each stop's arrivals into a rich capability report (`satorusaka.sgbus.arrivals.v1`), polling every 30 seconds.

Most useful third-party integrations look like this: a small amount of glue between a public API or a self-hosted service on the home network and a capability. The owner's list of 45 integration ideas (Linear doc 10) is mostly homelab and media services on the LAN. Making each one a container shuts out most households.

## Decision

Let an extension release ship one small **runtime module**: a single bundled JavaScript file that Haku runs in a sandbox it controls, with declared permissions. Any GitHub repository the Owner adds may ship one, and there is no cap on how many run per server. The module behaves as an in-process adapter. It can reach only the public HTTPS hosts its manifest declares and the home-network devices whose address the Owner typed, sees secrets only as opaque handles, gets the household location only at the precision the Owner allowed, and runs under hard CPU, memory, storage and rate limits. The Owner acknowledges a one-time third-party code notice, consents to each extension's permissions on install, and consents again whenever an update widens them. External adapters stay supported and remain the answer for what no sandbox should allow: the Docker socket, VPN tunnels, and anything needing host privileges.

### Threat model

The runtime module is untrusted. Treat every release as if its author, or whoever takes over the repository, is hostile. Haku pins releases by tag, commit and digest ([GitHub layout and verification](../sdk/extensions.md#github-layout-and-verification)), so a hostile update still needs the Owner to install it, but a widened update is a real path.

| Threat | Mitigation |
| --- | --- |
| Reading the database, the master key, other integrations' credentials or files | The module runs in a separate runner process that holds no database credentials, no key file and no file system access beyond its own read-only code. Inside it, the module runs in a WebAssembly JavaScript engine with no host APIs except the ones below. |
| Reaching Home Assistant, Postgres, the Docker network, the router or cloud metadata (SSRF) | The module has no sockets. Every connection goes through a broker in the server. Public hosts: `https://` on port 443 only, DNS resolved by the broker, private, loopback, link-local and metadata answers refused, the checked address pinned, redirects returned to the module rather than followed. Local devices: only the exact address and protocols in a setting the Owner filled in; `http://` is allowed there, and a self-signed certificate is trusted only by the fingerprint the Owner accepted. Loopback and Haku's own services (database, API) are refused even if typed. |
| Leaking the household's API key to another host | Secrets never enter the sandbox. The module asks for `secret("accountKey")` and gets a handle; the broker substitutes the value anywhere in a request (header, query or body) but only to a host or local device listed in that setting's `sendTo`, and refuses forged or leftover handles. Session cookies live in a per-origin jar in the broker; OAuth 2 tokens are held by a host-run helper. |
| Leaking the household's location | Location is a separate permission. The manifest asks for `coarse` (about 1 km) or `precise` with a reason; the Owner sees both at install and can downgrade. It can still reach the declared hosts, and consent says so. |
| Infinite loops, memory bombs, huge responses, request storms | Per-call CPU and wall-clock deadlines, a fixed heap, response and storage caps, per-extension request rate limits, and a breaker that pauses the module after repeated failures. |
| Bad or oversized reports | Output goes through the same path as adapter frames: catalog limits, capability schema validation, the 64 KB report cap, `rejectedReports`. |
| A sandbox escape | Defence in depth: an escape from the engine lands in a runner process with no secrets, no database and no network except the broker channel, which checks the extension identity the server assigned to that process. One runner process per connection, so an escape can't act as another extension or another connection. |
| Spectre-style timing attacks | No `SharedArrayBuffer`, no threads, coarse `Date.now()` and no `performance.now()`. The runner holds no secrets to read. |
| Supply chain inside the bundle | Out of scope for Haku to verify. The consent screen names the repository and commit, and the one-time notice says Haku doesn't review extensions. An optional catalog "reviewed" badge can come later. |

Out of scope, as today: a compromised host, reverse proxy or Haku image, and anything an external adapter does with what its operator gives it.

### The sandbox

**Choice: QuickJS compiled to WebAssembly, one runner child process per enabled extension.**

> As built (amended 22 December 2026): one runner per enabled runtime connection. Two connections to the same extension run in two processes, each with its own Node and WebAssembly overhead (about 55 to 85 MB). That keeps each connection's credentials, store and failures apart; the 48 MB WebAssembly cap is per runner, not a cap on process memory. There is no household cap; Studio shows each connection's memory (owner decision, 22 December 2026).

The server starts each runner with Node's permission model (`--permission`, no file system writes, no child processes, no workers, no native addons) and talks to it over an IPC channel. Inside the runner, the module runs in a QuickJS WebAssembly instance ([quickjs-emscripten](https://github.com/justjake/quickjs-emscripten)) with a memory limit and an interrupt handler for the CPU budget. The milestone 0 spike (HAK-87; throwaway code in commit dafae7b, `spikes/extension-runtime`, not kept on main) set the limits. QuickJS's own memory limit did not hold against a memory bomb, so the runner caps the WebAssembly memory itself at 48 MB. Stack 192 KB, CPU 2 s for `catalog` and 250 ms for `refresh` and `invoke`, 15 s wall time, 256 KiB result. Measured on a 4-core container with Node 22: startup about 50 ms, 55 to 85 MB per runner (mostly Node itself), the real bus code 240 ms for a cold catalog with 72 requests and 5 to 21 ms per refresh. Every attack test passed: undeclared and private hosts, rebinding, redirects, secrets to the wrong host, forged handles, untrusted certificates, loops, memory and stack bombs, hangs, oversized results, and file, network and child-process access from the runner. The owner's server (i5-12500T, 16 GB) fits many runners, so there is no per-server cap; each integration page shows its memory and CPU.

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

- `ctx.fetch(url, init)`: the broker. Methods GET, POST, PUT, PATCH, DELETE. Up to 4 in flight, 600 a minute with a burst of 300 (the bus timetable load needs about 70), 2 MiB per response, 10 s each.
- `ctx.secret(key)`: a handle for a secret setting, usable anywhere in a request to that setting's `sendTo` hosts or devices.
- Host-managed connections (milestone 2): WebSocket and MQTT clients and raw TCP or UDP to a local device's address, with the broker owning the socket. `ctx.settings` holds the non-secret settings as plain values.
- `ctx.household`: `{ latitude, longitude, timeZone }` at the granted precision, or null.
- `ctx.store`: a small key-value store (`get`, `set`, `delete`) in the database, with a quota from the manifest (default 1 MiB, at most 16 MiB). For caches like the day's bus stop list. Cleared on uninstall.
- `ctx.log(level, message)`: bounded, redacted, shown on the integration page.
- `ctx.now()`: the time, rounded to the second.

A compatibility layer (HAK-217, milestone 1) wraps these as web-standard globals (`fetch`, `Request`, `Response`, `Headers`, `URL`, `TextEncoder`, `crypto.subtle` run by the host, bounded `setTimeout`) with a bundler preset, so ordinary npm clients run unchanged. The globals add no new path out: they call the same broker.

Haku turns the results into adapter frames inside the server: a catalog snapshot, observations, results. From that point everything is the existing adapter path. Resource IDs, Space shares, publishing, staleness after 60 s without a report, command settlement and schema checks don't change. `refresh` runs only for bound keys, so a household that shows one bus stop polls one stop.

### Manifest and permissions

A `runtime` block in `haku-extension.json` declares the module and every permission. It replaces `adapter` for runtime extensions; an extension can still declare `adapter` too, for operators who prefer their own container.

```json
"adapter": {
  "household": true,
  "settings": [{ "key": "accountKey", "label": "LTA account key", "secret": true }, { "key": "hubAddress", "label": "Beszel hub address" }]
},
"runtime": {
  "module": { "path": "release/runtime.js", "sha256": "…" },
  "refreshSeconds": 30,
  "network": [
    { "host": "datamall2.mytransport.sg", "purpose": "Bus arrival times, stops and routes" }
  ],
  "location": { "precision": "precise", "purpose": "Finds the bus stops nearest home" },
  "sendTo": { "accountKey": ["datamall2.mytransport.sg"] },
  "local": [
    { "setting": "hubAddress", "protocols": ["https"], "purpose": "Server stats from your Beszel hub" }
  ],
  "storageBytes": 4194304,
  "actions": false
}
```

- `network` lists exact public host names (no wildcards, no IP literals, no ports), each with a purpose shown at consent.
- `local` lists home-network devices. Each names the non-secret adapter setting where the Owner types the address, the protocols allowed to it (`http`, `https`, `ws`, `wss`, `mqtt`, `mqtts`, `tcp`, `udp`), any extra `ports` on that host, and for MQTT the `topics` it may use.
- `oauth` (optional, later) gives a provider's authorize and token URLs and scopes; Haku runs the sign-in in Studio and keeps the refresh token as a secret.
- Settings are the extension's `adapter.settings`. `sendTo` names, for each secret setting, the hosts from `network` or `local:<setting>` devices that may receive it.
- `location` is `coarse` or `precise` with a reason, and goes with `adapter.household`.
- `refreshSeconds` is at least 15. The Owner can make it slower, not faster.
- `actions: true` is needed before Haku calls `invoke`, and the capability must define actions. The existing integration write policy still applies.
- The module is at most 1 MiB. Haku checks its digest like any artifact.

A permission is any of: a host, a local device or protocol, a secret's destination, the location precision, the storage quota, actions. An update that adds or widens one needs the Owner to consent again before it activates; until then the old release keeps running. Narrowing applies without asking.

### Secrets and the household location

Settings are stored as ADR-016's adapter settings are: sealed with the connection-credential cipher, returned to Studio only as "set". The difference is where they're used. For an external adapter, Haku sends values in `hello`. For a runtime module, values stay in the server; the runner holds handles. The broker substitutes a handle anywhere in a request but refuses one bound for a destination outside its `sendTo`. No module gets a plain secret in the first version; that becomes an explicit permission only if a real extension needs it. Request and response logs never include header values, bodies or query strings.

Location follows the same rule as `adapter.household`: sent only when granted, and a change restarts the module so `catalog` runs again.

### Fit with the adapter protocol and widget SDK v3

- **Adapter protocol.** Unchanged. A runtime module is a third connection kind beside Home Assistant and external adapters, with the same internal interface. A connection is created for the extension when the Owner enables its runtime; there is no endpoint or token.
- **Capabilities.** Unchanged. A module may report only the standard capabilities and its own extension's, as a linked external adapter can.
- **Widget SDK v3** (Linear project "Haku Widget Framework"). Widgets stay declarative; a module never draws anything and never ships UI. It produces capability reports, which v3 widgets bind like any other. Bounded history (doc 16) and render budgets (doc 18) apply to its reports as they do to adapters; a module serves provider history through an optional `history` handler and the `runtime.history` offers it declares, and Haku negotiates and checks every report ([HAK-211](https://linear.app/haku-displays/issue/HAK-211)). Validation passes (doc 13) gain a manifest check for `runtime` with the same diagnostic codes in CLI, Studio and server. Milestone 1 of v3 left the extension manifest unchanged, so `runtime` is part of format 1 `haku-extension.json` (amendment above) and moves with the rest of the manifest if a later extension format replaces it.
- **Tooling.** The SDK CLI gets `haku runtime dev`: the same QuickJS sandbox and broker locally, with recorded fixtures, so authors see budget hits and refused hosts before publishing. CI uses the same runner.

### Studio

- **One-time notice.** Before the first extension with code, the Extensions page shows "Extensions can run code on your Haku server": it runs in a sandbox, reaches only what it lists, never sees entered keys, and Haku doesn't review extensions. Wording and access labels (Internet, Exact or Approximate location, Home network, Widget actions) are in HAK-203; Widget actions was "Controls devices" until 15 December 2026, renamed because it read as if the module could control any device.
- **Install preview.** A "Runs on your Haku server" section under the widgets and capabilities: each host and its purpose, "Uses your household's location (precise)", each setting and where it is sent, storage, refresh interval, and whether it can control devices. The confirm button reads "Install and allow". The repository, tag and commit stay visible, as today.
- **Update preview.** Shows only what changed, with widened permissions first ("Now also contacts api.example.com"). A widened update needs "Update and allow"; the current release keeps running until then.
- **Integration page.** Status (running, paused, failing), last refresh, calls and fetches in the last hour, budget hits, refused requests by host, recent log lines, and the settings form. A Pause switch stops the runner without uninstalling.
- **Server kill switch.** `HAKU_V1_EXTENSION_RUNTIME=off` disables all runtime modules for operators who want the ADR-016 rule back.

## Milestones

Tracked in Linear project "Haku Extension Runtime".

0. **Decisions and spike** (done). Engine, limits and memory per runner measured; notice wording agreed.
1. **Core runtime.** `runtime` manifest validation, runner lifecycle, `catalog`, `refresh` and `invoke`, the broker (public hosts, local devices, certificate trust, secret handles, cookie jar), household permission, limits, status page, kill switch, install consent and the one-time notice, the compatibility layer.
2. **Connections.** Host-managed WebSocket and MQTT, raw TCP and UDP to the Owner's address. Prove TrueNAS, Uptime Kuma, MQTT and NUT.
3. **Media, history and storage.** Images through the broker, provider history reports, store quotas. Prove Immich, Jellyfin and Prometheus.
4. **Sign-in and updates.** OAuth 2 helper, permission diff and re-consent on update, Pause. Prove Spotify and Google Calendar.
5. **Author tooling and reference ports.** `haku runtime dev`, SDK types, template repository, docs. Port `haku-sg-bus-arrivals` and keep its container as an option.

Milestone 1 followed widget SDK v3 Milestone 1; `runtime` is declared in `haku-extension.json`.

## Alternatives

- **Keep external adapters only.** Rejected as the only path: it is the right boundary for the Docker socket, VPN tunnels and heavy integrations, but a container per extension keeps most households out. It stays supported.
- **Full access, as Home Assistant custom integrations and Homebridge plugins have.** Rejected by the owner: Haku holds every household's tokens, and the owner's integration ideas fit the sandbox once LAN access, connections, OAuth, images and history are host features.
- **A richer declarative connector.** Rejected as the main path (see the table above). Adding custom headers and paging to the HTTP JSON connector is still useful on its own.
- **Run modules in the server process.** Rejected: any engine bug would expose the database and the master key.
- **Let widgets fetch from the display.** Rejected, as in ADR-016: it bypasses the typed catalog, puts keys on every display and multiplies requests.

## Consequences

- Haku runs third-party code for the first time. Its security now depends on QuickJS, the WebAssembly sandbox and the broker. Each needs fuzzing of the host API, a sentinel-secret test across every error path, and SSRF tests against private, IPv6, DNS-rebinding and redirect cases before release.
- Haku ships and patches a JavaScript engine. QuickJS updates join the dependency update routine.
- Each running module costs a process, about 55 to 85 MB. There is no cap; the integration page shows each one's cost.
- Extension authors get a smaller, slower JavaScript than Node: no npm packages that need Node built-ins, and sockets only through host-managed connections. The compatibility layer covers the web-standard APIs most clients use.
- Data an extension legitimately receives can still go to its declared hosts. Consent shows where it goes; no sandbox can stop that.
- An outside security review of the broker and runner is recommended before release.
- The security model in [security.md](../proposals/server-v1/security.md) gains a runtime-module row, and ADR-016's rationale gets a pointer here when this is accepted.

## Open questions for the owner

Answered on 14 December 2026: one process per extension; location asked by the manifest with a reason and downgradable by the Owner; any repository the Owner adds; no per-server cap; home network access required; sandbox with permissions rather than full access. Remaining: none for this ADR. Engine and budgets are settled by the spike; the manifest block is in `haku-extension.json` (amended 14 December 2026).
