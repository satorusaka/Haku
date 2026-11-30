# Realtime and adapter protocols

This proposal governs messages after an authenticated [HTTP upgrade](openapi.json). All wire payloads are UTF-8 JSON objects. Parse with strict versioned schemas from `packages/contracts` in implementation. Strings, arrays, value trees and documents are bounded. Below, IDs are UUID strings unless noted, times are RFC 3339 UTC, protocol versions are integer majors, and omitted fields are disallowed unless stated. Validate capability-defined values and arguments against Haku's compiled capability catalog.

## Display channel

Connect to `GET /api/v1/runtime/stream` with the pairing cookie, the configured Origin and subprotocol `haku.display.v1`. A display that understands `settings` frames offers `haku.display.v1.settings` first; the server selects it, and older displays that offer only `haku.display.v1` never receive those frames. An unsupported subprotocol upgrade receives HTTP 426 with the required subprotocol. Only Haku sends application data on this socket. Limit the HTTP snapshot to 512 KiB and WebSocket frames to 256 KiB. Oversized projections fall back to a snapshot invalidation. The initial `sync` is mandatory. Use safe positive `seq` counters per connection starting at 1 and close before wrap. Heartbeats are sent every 15 seconds. Reconnect after 45 seconds without server frames with capped jittered backoff. A malformed application frame or missing sequence requires a fresh connection and snapshot. Close codes are 1008 for policy violations, 1009 for excess payload, 1011 for server failure and 1013 for overload or restart. If a connected device is revoked, send `revoked` then close. If socket setup fails, use the HTTP session lookup to distinguish temporary failure and confirmed revocation.

Every frame has `v:1`, `seq` and `type`. Additional fields are defined by type.

| Type | Fields | Receiver |
| --- | --- | --- |
| `sync` | `revisionId` nullable, `projectionVersion` uint | Fetch the current snapshot if published. On every reconnect confirm both IDs through HTTP. |
| `state` | `revisionId`, `projectionVersion`, `widgets` array of complete widget state entries | Apply the replacement state projection to the matching loaded revision. Ignore superseded versions. |
| `command.result` | `revisionId`, `commandId`, `outcome` enum of confirmed, different, failed, unknown, canceled | Resolve pending UI without caching it. Use HTTP command retrieval after a disconnect. |
| `navigation` | `revisionId`, `navigationId`, `pageId`, `returnPageId`, `expiresAt` | Apply only if current, loaded, within its lifetime and newer than the last applied intent. A duplicate ID has no effect. |
| `settings` | `version`, `householdVersion` | Sent only on `haku.display.v1.settings` connections: once after the first `sync`, then whenever the display's settings or the household location change ([ADR-030](../../decisions/ADR-030-display-settings.md)). Read `GET /api/v1/runtime/settings` when either value differs from the cached settings. |
| `revoked` | `pairingId` | Clear the scoped cache and return to pairing. |
| `heartbeat` | none | Refresh connection liveness. |

`projectionVersion` increases for each changed projection per active server process. It is paired with the connection generation and is never compared across connections. The server serializes snapshots and frames so a client that receives both can retain the highest applicable projection. HTTP snapshot responses contain `revisionId`, `projectionVersion`, full `configuration`, installed widget definitions, complete filtered widget projection, and an optional current navigation intent. The client requests the announced revision. An intervening publication returns 409 and the preferred revision ID. Applying a publication requires a complete matching document and state. Failures keep the last complete layout. Offline values are stale or unavailable. Live state comes from the latest eligible fresh provider report. A slow subscriber gets coalesced state and bounded reliable notices, then a close if it cannot catch up. Reconnect obtains current state without replaying history. The HTTP routes provide command submission, status, and manual navigation acknowledgment.

The paired snapshot replaces a binding ID with `null` when the resource is retired or no longer has the capability. A disabled resource keeps its binding ID, and its input reports unavailable with no available actions. The `availableActions` list includes typed controls with enabled resources, write-enabled integrations and fresh eligible data. Read-only integrations still supply state. Policy changes refresh affected displays without a new publication. The stored revision retains its original bindings for authorized Studio history.

An active Context intent includes `returnPageId`, the pairing's last reported manual page if that page still exists in the active revision, or Home. An expired or invalidated intent prompts a `sync` and the next snapshot has `navigation: null`. The client restores that return page if it remains valid and the occupant has not picked a page in the meantime. The client reports manual navigation with `POST /api/v1/runtime/navigation` and the current revision and page. The server clears the intent and suppresses events already accepted for that display. Later provider events can still navigate. A replacement pairing starts with Home as its fallback until it reports a manual page.

```mermaid
sequenceDiagram
    participant K as Paired kiosk
    participant S as Haku runtime
    participant D as PostgreSQL
    K->>S: Open authenticated WebSocket
    S-->>K: sync with active revision
    K->>S: GET snapshot for revision
    S->>D: Read immutable revision and access state
    S-->>K: Snapshot and current projection
    S-->>K: state for same revision
    Note over K,S: Network loss keeps complete offline layout
    K->>S: Reconnect and obtain fresh snapshot
```

## External adapters

For v1, Haku dials a private WebSocket endpoint using subprotocol `haku.adapter.v1` and an integration-specific bearer credential. An external adapter can run in a separate Compose service or host. Configure each endpoint and token through the Owner. Require TLS for connections outside the dedicated private Docker link and keep the adapter outside the database network. Home Assistant implements the same application-facing operations through an in-process adapter against its own upstream protocol. External adapter configuration and provider secrets live with the adapter operator.

The server accepts cleartext external adapter connections only for explicitly configured Docker hostnames resolving entirely to private addresses. Explicit Home Assistant HTTP endpoints must also resolve to private addresses. Check all resolved addresses on every connection attempt, pin the selected address for that attempt, preserve the configured hostname for TLS verification, and disallow redirects. Loopback and link-local destinations are outside the provider connection boundary.

Start with a 5-second connect or handshake deadline, 30-second heartbeat timeout, 256 KiB frames, batched catalog/state messages of at most 100 entries, and bounded retry backoff. Each Haku connection has a fresh opaque `generation` UUID. Every frame includes `v:1`, `type`, `generation`, and a positive `seq` per direction. Ignore an old generation or duplicate sequence. On a sequence gap, reconnect and resync. Haku retains the prior catalog until it receives a validated complete new snapshot. The adapter sends the initial catalog and state, then explicit resource changes. The Owner can revoke the connection and rotate its credential. Haku must stop ingesting from the old generation at the access change and isolate errors to that integration.

The catalog accepts up to 2,000 active resources per integration. A complete snapshot retires keys that are absent. When a resource is temporarily unavailable, keep it in the catalog and report its observation as unavailable. If a retired key returns, Haku allocates a new resource ID. Space shares and published bindings refer to Haku resource IDs.

The [shared wire schemas](../../../packages/contracts/src/v1-adapter.ts) cover both message directions. A nonfinal catalog batch must contain resources. Each resource must use supported capabilities advertised in `ready`. The server processes accepted frames in sequence and commits the complete catalog before accepting live changes. Observations received before `baseline.end` carry a baseline marker through the ingress boundary.

After the upgrade, Haku waits up to five seconds for `ready` and 30 seconds for the complete baseline. It pauses reads during application of a frame and can hold up to 32 queued frames or 1 MiB, whichever is reached first. Invocation is enabled after the consumer applies the baseline. A sent invocation still needs a result and, for a device control, a confirming observation.

| Direction and type | Additional fields and semantics |
| --- | --- |
| Haku → adapter `hello` | `integrationId`, `supportedMajors:[1]`. First Haku frame of a new generation. |
| Adapter → Haku `ready` | `major:1`, `adapterName`, `adapterVersion`, `providerInstanceId`, `capabilities` array of supported IDs. Haku serves the standard capabilities and, for a connection linked to an extension, that extension's. Other IDs, such as unknown versions or another extension's capabilities, are unsupported. |
| Adapter → Haku `catalog` | `snapshotId`, `batch` zero-based, `final` boolean, `resources` array of `key,label,capabilities`. Keys are provider-local stable strings (128 bytes max). Apply the assembled catalog atomically. |
| Adapter → Haku `resources.changed` | `upserts` array of catalog entries and `retiredKeys` array of keys. Explicit retirement differs from temporary failure. |
| Adapter → Haku `observations` | `observations` array of `key,capability,reportedAt,availability,value`. Availability is `ready` or `unavailable`. Value is a JSON object that follows the named capability's report schema, or null if unavailable. Haku drops a report that doesn't match the schema or exceeds 64 KB and counts it in the connection's `rejectedReports`. Haku uses receipt time for expiry. Until `baseline.end`, observations initialize state and cannot initiate rules. |
| Adapter → Haku `baseline.end` | `snapshotId` matching the final catalog. Required once per generation before sending live events. Missing observations remain unavailable. |
| Adapter → Haku `event` | `eventId,key,capability,name,occurredAt,value`. Event IDs are stable within one adapter instance across retries. Only events permitted by the capability are eligible. Haku assigns its own ingest-time deadline, bounds age and deduplicates by connection instance plus event ID. |
| Haku → adapter `invoke` | `invocationId,key,capability,action,args,expiresAt`. `args` holds up to 8 scalar arguments. Haku resolves keys and validates args against the action's schema in the capability. Adapter honors the deadline and rejects a reused ID with different payload. |
| Adapter → Haku `result` | `invocationId,outcome` of `accepted`, `declined`, or `unknown`. Acceptance is distinct from a fresh provider observation confirming the intent. |
| Either direction `ping` or `pong` | `nonce` UUID, copied into the response. |

### Extension capabilities

An installed extension can define capabilities ([ADR-031](../../decisions/ADR-031-widget-sdk-and-style-system.md), [extension capabilities](../../sdk/extensions.md#capabilities)). When the Owner adds an external adapter, they can link it to one installed extension with `extensionId`. The link is fixed for the connection's life. A linked connection may serve the standard capabilities and that extension's, using the active release's definitions. Haku checks every report and event value against the capability's report schema. It drops one that doesn't match and counts it, and the connection stays open. A resource whose capabilities are all unsupported is left out of the catalog, or retired when an update leaves it with none.

An input with an extension capability can be bound only to a resource from a connection linked to the extension that defines the capability. Otherwise publishing answers `INCOMPATIBLE_RESOURCE`. The paired snapshot carries the definitions of the extension capabilities its widgets use in `capabilities`, so a display can build control arguments. An extension action dispatches through the linked adapter. `accepted` settles the command as `confirmed`, `declined` as `failed`, and no answer before the deadline as `unknown`. Updating the extension reconnects its linked connections with the new release's capabilities. It can't be removed while a connection is linked.

Support `light.power.v1` with a boolean `isOn`, an optional 0–100 `level` for dimmable lights ([ADR-024](../../decisions/ADR-024-light-level.md)), and `setPower {isOn:boolean}`, `sensor.number.v1` with a finite numeric `value` and optional unit of up to 32 characters, `media.playback.v1` and `calendar.events.v1` ([below](#media-and-calendar-capabilities)). For each, `changed` is the event name and its value is the capability's reported object. Widget packages reference capabilities by version. New capabilities require a server contract decision. Durable rule input and effects use one bounded ingest/evaluation path. A rule may target a published page only in its display and Space. Resolve competing eligible rules by explicit priority then stable rule ID. Manual navigation suppresses the current trigger. Hold an intent only during its configured validity window, capped at five minutes in v1. A new snapshot after outage is a baseline. Deactivation or invalidation clears matching intent. Restore the previous page if it remains in the active revision, otherwise use Home. Record skip and expiry outcomes. Device actions are outside Context v1.

### Media and calendar capabilities

`media.playback.v1` reports a player's `state` (`playing`, `paused` or `idle`), the track's `title`, `artist` and `album`, its `source`, an `artwork` reference, `duration` and `position` in seconds, the time `positionAt` when the position was measured, a 0–100 `volume`, and `supports`, which says whether the player accepts each action. A display counts the position forward from `positionAt` while playing, so a provider reports on changes rather than every second. The actions are `play`, `pause`, `next`, `previous` and `setVolume {volume}`. `play`, `pause` and `setVolume` confirm through the reported state; `next` and `previous` settle on the provider's answer. `artwork` is the provider's own reference. Displays load artwork only through the server ([HAK-132](https://linear.app/haku-displays/issue/HAK-132)).

`calendar.events.v1` reports `events`, at most 20 in the next 24 hours, earliest first, each with a `title`, ISO 8601 `start` and `end` with an offset, an `allDay` flag and an optional `calendar` name. It has no actions. Smart rotate ([ADR-026](../../decisions/ADR-026-smart-rotate.md)) works out when an event starts from these times. [Fixture adapter](../../../examples/media-calendar/README.md)

Context accepts up to eight provider events per second per integration. A live event may be at most 30 seconds old or five seconds ahead of the server clock. The event and the matching rule versions and activation IDs commit atomically. Provider event IDs deduplicate across reconnects for the same integration and provider instance. The queue accepts up to 256 unexpired events, retains at most 4,096 events and 8,192 rule jobs, and gives new work ten seconds to be evaluated. Ingest prunes records older than ten minutes. The built-in adapter derives events from live Home Assistant power transitions with validated old and new states. Baseline, refresh, same-power and unavailable-state reports update observations without enqueuing navigation events.

`providerInstanceId` is a stable UUID that the adapter operator persists across restarts and software or credential changes for the same provider. Use a fresh UUID when the provider instance changes. Haku binds the UUID during enrollment and checks it before applying any catalog update on a new connection. A mismatch makes the integration incompatible. It preserves the old catalog and requires the Owner to enroll a replacement as a separate integration.

The built-in Home Assistant adapter binds to the authenticated account returned by `auth/current_user`. It discovers readable lights that have an enabled entity registry entry and uses the registry ID as the catalog key. Entity names can change while the registry ID stays stable. The adapter subscribes to light state changes before fetching the baseline and discards reports older than the latest accepted update. A light entering or leaving the readable set prompts a fresh registry and state snapshot. Reconnecting with a different account cannot update an existing catalog. [Home Assistant WebSocket API](https://contributors.home-assistant.io/core/internals/websocket-api/) · [Account command](https://github.com/home-assistant/core/blob/dev/homeassistant/components/auth/__init__.py) · [Entity registry command](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/entity_registry.py)

For `setPower`, the adapter checks the registry ID and enabled status immediately before submitting one `light.turn_on` or `light.turn_off` call with a single entity name. Home Assistant's WebSocket service call uses the entity name as its target. A registry change between that check and service execution remains a provider-side race. A missing or reassigned entry declines the command. A service acknowledgment says Home Assistant accepted the call. Observations remain the source of light state. A timeout or loss after submission leaves the result uncertain. [Service command](https://github.com/home-assistant/core/blob/dev/homeassistant/components/websocket_api/commands.py) · [Target validation](https://github.com/home-assistant/core/blob/dev/homeassistant/helpers/config_validation.py)

### Paired display commands

Commands expire eight seconds after acceptance and outcomes are retrievable for 24 hours. A pairing can submit up to 60 new commands a minute. The server retains at most 10,000 rows, admits up to 32 pending commands with one per resource, and runs four at a time. Identical retries for a retained ID return its stored status. After expiry or restart, an unsent command is canceled and a call that may have reached its provider is marked unknown. Before the committed dispatch transition, the server rechecks the pairing and revision, current binding, its capability and declared action, resource enablement and write policy identities, provider generation, and fresh state.

A command names an action and its arguments (HAK-121). The server accepts it only when the active published binding declares that action for the input, which happens when one of the widget's controls sends it and the input's capability defines it. It checks the arguments against the action's schema in the capability ([capability schemas](../../sdk/presentation.md#capability-schemas)) and answers `422 INVALID_ARGUMENTS` on a mismatch. A command records its capability, action and arguments.

Some actions show their effect in the resource's own report; today that is `light.power.v1` `setPower`. With a fresh matching value at dispatch, such a command can complete without a service call. Otherwise the server waits for provider acknowledgment and a fresh observation newer than the dispatch baseline. A matching value confirms the command. An eligible opposite value at expiry records a different outcome. Any other action settles on the provider's answer: accepted is `confirmed`, declined is `failed`, and no answer is `unknown`. An action the adapter protocol cannot carry fails without dispatch. Other uncertain outcomes require a fresh provider report before the resource can accept another command. An observation confirms reported state and may reflect other actors acting on the same light.

After committing an outcome, the server can send `command.result` to the originating pairing while its revision remains active. Each socket queues up to 16 result notices and closes if the queue or buffered-byte ceiling is exceeded. Reconnecting displays retrieve interrupted commands over HTTP. Outcomes from a prior revision remain available to the pairing over HTTP through their normal retention window.

The server tracks observations in memory by resource ID, capability and connection generation. A known value becomes stale when the connection closes or after 60 seconds without an accepted report. During reconnect, the completed baseline replaces the prior observations. Resource removal and capability changes discard affected reports. Home Assistant refreshes readable light state every 20 seconds.

Example frames for contract fixtures

```json
{"v":1,"seq":1,"type":"sync","revisionId":null,"projectionVersion":0}
{"v":1,"seq":2,"type":"heartbeat"}
```

```json
{"v":1,"type":"hello","generation":"1dc40fba-8cc4-446d-b73c-3bba60c1ad81","seq":1,"integrationId":"c7088292-50c1-40df-8e7d-2393e9080cee","supportedMajors":[1]}
{"v":1,"type":"ready","generation":"1dc40fba-8cc4-446d-b73c-3bba60c1ad81","seq":1,"major":1,"adapterName":"Example sensor","adapterVersion":"1.0.0","providerInstanceId":"6d276a5b-e753-4598-b369-3ba287d0892d","capabilities":["sensor.number.v1"]}
```

## Display settings

Display settings are stored on the server for each display ([ADR-030](../../decisions/ADR-030-display-settings.md)) and apply without republishing. `GET /api/v1/runtime/settings` returns the settings, their version, the household version, the settings PIN verifier and the appearance schedule. The verifier is PBKDF2-SHA-256 with a 16-byte salt, so the settings page stays locked while offline. Changing a setting from the display uses `PUT /api/v1/runtime/settings` with the cached version and needs a connection. The schedule lists seven local days of switch times: sunrise and sunset calculated by the server from the household location, or each display's custom times in the household (or server) time zone when no location is set. A display reports its viewport with `POST /api/v1/runtime/viewport` for Studio's screen choice. After an upgrade, a display sends the values it kept in browser storage once with `POST /api/v1/runtime/settings/import`; the server keeps them only if the display has never had settings saved.
