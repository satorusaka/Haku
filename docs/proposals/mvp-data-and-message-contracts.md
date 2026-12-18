# Haku MVP data and message contracts

This handoff specifies the initial v1 implementation contract for a paired display, one Grid page, and one Home Assistant light. The first build can use a fixture adapter before connecting to the real light.

The [MVP lifecycle](../decisions/ADR-009-mvp-display-lifecycle.md), [platform](../decisions/ADR-010-mvp-platform.md), [frontend](../decisions/ADR-011-mvp-frontend-display-authoring.md), [display contract](../decisions/ADR-012-mvp-display-contract.md), and [widget format and identity](../decisions/ADR-013-mvp-widget-format-and-identity.md) decisions govern this handoff. The field names, endpoints, message envelope, and storage choices are the baseline for the first build and its acceptance checks.

## 1. Data ownership

| Record | Source of truth | Changes when |
| --- | --- | --- |
| Display and pairing | Haku server | The owner creates a display, redeems a pairing, or replaces or revokes a browser. A display survives its pairing. |
| Display draft | Haku server, editable through Studio | The owner changes a profile, page, placement, setting, binding, or navigation order. |
| Published configuration | Haku server, immutable by revision | A valid whole-display draft is published. The browser can keep a complete copy for offline use. |
| Resource and binding | Integration catalog and published widget instance | The adapter discovers a resource, or the owner publishes a new binding. |
| Control grant | Haku server | The owner explicitly authorizes one display, widget instance, and bound resource for an action. The grant is independent of the layout revision. |
| Reported data | Integration adapter | Home Assistant reports a state or the adapter detects loss of freshness. |
| Command progress | Haku server during execution and display while rendering feedback | A request is accepted, confirmed, contradicted, rejected, or times out. |

Use opaque string IDs. A widget instance survives moves and orientation changes. Copying a page creates new page and widget IDs and copies no control grants. A Haku resource ID maps server-side to one integration installation and provider entity. It remains stable across ordinary reconnects. If a mapping can no longer be resolved safely, flag it for rebinding in Studio. Provider URLs, tokens, and raw service requests stay on the server.

## 2. Drafts, revisions, and definitions

The following TypeScript is a compact description of the JSON shapes. Validate all input at runtime with Haku-owned schemas. `Id` stands for an opaque identifier, `Instant` for a UTC timestamp, and version counters are nonnegative safe integers. The examples use readable IDs.

```ts
type Id = string;
type Instant = string;
type Orientation = "landscape" | "portrait";
type Footprint = { cols: number; rows: number };
type GridProfile = Footprint & {
  widthCssPx: number;
  heightCssPx: number;
  paddingCssPx: number;
  gapCssPx: number;
};
type Placement = Footprint & { instanceId: Id; col: number; row: number };
type WidgetInstance<Binding extends Id | null> = {
  id: Id;
  definitionId: Id;
  settings: { label: string };
  bindings: { light: Binding };
};
type Page<Binding extends Id | null> = {
  id: Id;
  title: string;
  background: null | { type: "solid"; color: string };
  widgets: WidgetInstance<Binding>[];
  layouts: Partial<Record<Orientation, { type: "grid"; placements: Placement[] }>>;
};
type DisplayConfig<Binding extends Id | null> = {
  defaultOrientation: Orientation;
  profiles: Partial<Record<Orientation, GridProfile>>;
  pages: Page<Binding>[];
  pageOrder: Id[];
  homePageId: Id | null;
};
type DisplayDraft = {
  version: 1;
  displayId: Id;
  draftVersion: number;
  activeRevisionId: Id | null;
  config: DisplayConfig<Id | null>;
};
type PublishedDisplay = {
  version: 1;
  displayId: Id;
  revisionId: Id;
  publishedAt: Instant;
  config: DisplayConfig<Id> & { homePageId: Id };
  definitions: WidgetDefinitionV1[];
};
```

- Grid coordinates are zero based from the top-left. A 2×2 placement at `col: 0, row: 0` occupies columns 0–1 and rows 0–1. Footprints use whole cells. The first test profile is 800×480 CSS pixels with a 10×6 grid. Empty cells persist.
- Keep widget settings and bindings on the page instance, with placements per orientation. The first development fixture uses landscape. The shape permits a separate portrait layout without duplicating instances or permissions. A copied page must pass the destination's layout and binding checks. Keep backgrounds outside grid placements.
- Drafts can save an unbound or unplaced widget for further editing. Before activation, validate ownership and unique IDs, complete page order and Home, the selected grid profile, required placements for configured layouts, bounds, collisions, footprints, definitions, and typed bindings. Separate an invalid binding, which blocks publish, from a known compatible light that is temporarily offline, which can render as unavailable.
- Activate the immutable revision and update the display's active pointer in one PostgreSQL transaction. Notify connected displays after commit. Validate the expected draft version and active revision again at activation. Reject a concurrent edit or publish with a conflict; Studio reloads the latest draft and active pointer.

Example draft that produces the revision used in the sync and command examples:

```json
{
  "version": 1,
  "displayId": "kitchen-display",
  "draftVersion": 4,
  "activeRevisionId": "display-revision-6",
  "config": {
    "defaultOrientation": "landscape",
    "profiles": {
      "landscape": {
        "cols": 10, "rows": 6, "widthCssPx": 800, "heightCssPx": 480,
        "paddingCssPx": 12, "gapCssPx": 8
      }
    },
    "pages": [
      {
        "id": "kitchen-home",
        "title": "Kitchen",
        "background": null,
        "widgets": [
          {
            "id": "kitchen-light-widget",
            "definitionId": "builtin.light",
            "settings": { "label": "Kitchen light" },
            "bindings": { "light": "resource-kitchen-light" }
          }
        ],
        "layouts": {
          "landscape": {
            "type": "grid",
            "placements": [
              { "instanceId": "kitchen-light-widget", "col": 0, "row": 0, "cols": 2, "rows": 2 }
            ]
          }
        }
      }
    ],
    "pageOrder": ["kitchen-home"],
    "homePageId": "kitchen-home"
  }
}
```

### First widget definition

```ts
type WidgetNode =
  | { type: "stack"; children: WidgetNode[] }
  | { type: "text"; setting: "label" }
  | { type: "lightStatus"; input: "light" }
  | { type: "powerControl"; input: "light"; action: "setPower" };
type WidgetDefinitionV1 = {
  version: 1;
  id: Id;
  definitionRevisionId: Id;
  footprints: Footprint[];
  inputs: { light: "light.v1" };
  actions: { setPower: { type: "light.setPower"; input: "light" } };
  root: WidgetNode;
};
```

Example definition shared by Studio preview and the display:

```json
{
  "version": 1,
  "id": "builtin.light",
  "definitionRevisionId": "builtin.light.r1",
  "footprints": [{ "cols": 2, "rows": 2 }],
  "inputs": { "light": "light.v1" },
  "actions": { "setPower": { "type": "light.setPower", "input": "light" } },
  "root": {
    "type": "stack",
    "children": [
      { "type": "text", "setting": "label" },
      { "type": "lightStatus", "input": "light" },
      { "type": "powerControl", "input": "light", "action": "setPower" }
    ]
  }
}
```

Limit supported node types, document size, and depth. Interpret only declared settings, input references, and action intents. The renderer draws the widget and emits an intent; Studio previews with fixtures and a simulated handler. The display app handles real commands. The JSON contract is independent of frontend frameworks and component libraries.

Published responses embed the resolved definitions used by that revision, so offline rendering remains reproducible. Instances reference the stable definition ID in the catalog. For future shared definition updates, validate all published uses and activate newly composed revisions across affected displays together. This preserves [the agreed MCP and shared definition behavior](../decisions/ADR-008-mcp-authoring.md), including all-or-nothing compatibility and rollback. Packaging, agent authoring, and this cross-display activation path are outside the first light slice.

## 3. Minimum HTTP surface

Paths are relative to `/api/v1`. Studio uses an owner session. Paired display endpoints derive the display and pairing from the authenticated session.

| Caller | Request | Result |
| --- | --- | --- |
| Studio | `GET /studio/displays/:id/draft` | Current `DisplayDraft`. |
| Studio | `PUT /studio/displays/:id/draft` with `{expectedDraftVersion, config}` | Saved draft and new draft version, or `409 DRAFT_CHANGED`. |
| Studio | `POST /studio/displays/:id/publish` with `{expectedDraftVersion, expectedActiveRevisionId}` | `{revisionId, publishedAt}`; `409 DRAFT_CHANGED` / `REVISION_CHANGED`, or `422 INVALID_PUBLICATION` with field issues. |
| Studio | `GET /studio/resources?capability=light.v1` | Normalized list of `{id, label, capability}` for matching resources. |
| Studio | `PUT /studio/displays/:id/control-grants/:instanceId` with `{expectedActiveRevisionId, resourceId, action: "setPower", enabled}` | Applies the owner's explicit choice to the matching published instance and bound resource, or returns a conflict if either changed. |
| Studio | `POST /studio/displays/:id/pairing-links` | `{url, launchUrl, expiresAt}`; the QR code contains the pairing `url`, and `launchUrl` is the stable address. |
| Studio | `DELETE /studio/displays/:id/pairings/:pairingId` | `204` after revoking the selected browser pairing. |
| Target browser | `POST /pairings/redeem` with `{displayId, token}` | Display cookie plus `{displayId, pairingId}`. Verify that the token was issued for that display and consume it once on successful redemption. |
| Display | `GET /display/session` | `{displayId, pairingId, activeRevisionId}`, `401 PAIRING_REQUIRED`, or `403 PAIRING_REVOKED`. |
| Display | `GET /display/config?revisionId=...` | Complete `PublishedDisplay` if it is still active; `409 REVISION_CHANGED` if superseded. |
| Display | `POST /display/commands` | `202` accepted for processing, or a structured error. Terminal feedback arrives on the paired WebSocket. |

In this proposal, a first publication can show a light read-only. The owner then grants live control in Studio. Grant changes update the rendering hint without creating a layout revision. When publication removes an instance or changes its binding, retire the old grant in the same transaction, even if a later publication restores the previous binding. The grant's key is the display ID, instance ID, resource ID, and action. Copies always start with new instance IDs.

Keep draft saves and publication behind application operations that can also back future MCP tools. The first-owner setup code and optional OIDC linking establish the same owner identity before any Studio write is allowed. Pairing redemption should require a deliberate action on the target browser. Generating a replacement link leaves the existing browser active. Redeeming it replaces that browser's server-side session while preserving the display. Use separate secure, HTTP-only owner and display cookies. Validate same-origin browser mutations and derive all device authority from the server-side pairing.

Errors use `{error: {code, message, issues?, activeRevisionId?}}`. Validation issues use `{path, code, message}` with a JSON Pointer to the relevant field. Responses containing display or owner data use `Cache-Control: no-store`. The display app explicitly stores the validated offline records it needs.

### Launch URL and re-pairing

> Superseded on 18 December 2026 by device-first pairing ([ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) amendment, [display system](../architecture/display-system.md#mvp-setup-and-publication)): every kiosk opens `/display`, and pairing links are gone. Kept for history.

Use `https://haku.example/display/kitchen-display` as the example permanent address and `https://haku.example/display/kitchen-display#pair=EXAMPLE_TOKEN` as its pairing link. The path uses the stable display ID. The server serves the display app shell at that route. The fragment is read by the browser and stays out of the initial HTTP request. See [RFC 3986, section 3.5](https://www.rfc-editor.org/rfc/rfc3986.html#section-3.5).

| Arrival | Display app behavior |
| --- | --- |
| A valid session matches the display ID in the path | Open the runtime, ignore any pairing fragment, and replace the address in browser history with the permanent URL. Both the clean address and the original kiosk startup link work. |
| No matching session, with a pairing code | Offer explicit pairing. Submit the path's display ID and code to the redemption endpoint. On success, use the new session and remove the code from the address. An invalid, consumed, or expired code leaves the browser on pairing with instructions to get a fresh link. |
| No matching session and no code | Show pairing instructions for the requested address. The owner generates a fresh link for the same display. The launch address grants no access by itself. |
| Haku is unreachable | A previously paired browser with a matching cached display and pairing can reopen the last published pages from either address. Ignore the fragment during offline startup. A browser without a matching local pairing and cache shows that pairing or loading needs a connection. |

Check the session's display ID before opening the live stream or fetching a configuration. A browser paired to a different display must not show that display's live or cached pages at the requested path. Keep pairing fragments out of persistent app data and cache keys. On replacement, keep the old session active until a fresh link is successfully redeemed for that display. Then invalidate the old session and keep the published revision, bindings, and control grants attached to the logical display. Apply the existing cache-clearing rule if Haku confirms revocation.

## 4. Display WebSocket and reconnect

One authenticated stream at `/api/v1/display/stream` per running display app. Use `wss:` through the reference reverse proxy. Check the configured browser origin and current pairing at upgrade. Every frame has `version: 1` and an increasing `seq` local to that connection. The first data frame is a complete state report. Send a new complete report when publication, widget state, or a control grant changes. A complete report is small for this slice and lets reconnect use the current state without replaying a log.

```ts
type LightReport = { isOn: boolean; receivedAt: Instant };
type ReportedLight =
  | { availability: "ready" | "stale"; report: LightReport }
  | { availability: "unavailable"; report: null };
type WidgetState = {
  instanceId: Id;
  light: ReportedLight;
  powerAllowed: boolean;
};
type Envelope = { version: 1; seq: number };
type DisplayFrame = Envelope & (
  | { type: "display.state"; revisionId: Id | null; widgets: WidgetState[] }
  | { type: "display.revoked"; pairingId: Id }
  | { type: "heartbeat" }
  | {
      type: "command.result";
      revisionId: Id;
      commandId: Id;
      outcome: "confirmed" | "different" | "failed" | "unconfirmed";
    }
);
```

A `null` revision means the active pairing has never received a publication; send an empty widget list and show a waiting screen. `powerAllowed` is a rendering hint. Server authorization still governs commands. `ready` requires a synchronized provider feed and a valid report. A steady on/off value does not become stale just because it hasn't changed. Loss of the feed makes its retained value stale. A provider-reported unavailable entity is unavailable while connected.

Example state frame after the kitchen light reports that it is on:

```json
{
  "version": 1,
  "seq": 12,
  "type": "display.state",
  "revisionId": "display-revision-7",
  "widgets": [
    {
      "instanceId": "kitchen-light-widget",
      "light": {
        "availability": "ready",
        "report": { "isOn": true, "receivedAt": "2026-11-19T04:00:00Z" }
      },
      "powerAllowed": true
    }
  ]
}
```

1. On connect or reconnect, begin a new connection generation and wait for its first state frame. Discard late callbacks from older connections. The server captures and queues that starting report in the same ordering path as later state updates.
2. Keep the most recent announced revision and state frame. If that revision is not loaded, fetch that exact active revision over HTTP. Retain the last complete layout while loading. If a newer frame supersedes the fetch or HTTP returns `REVISION_CHANGED`, discard the superseded response and synchronize to the latest announcement. If a newer announcement has not arrived after a revision conflict, reopen the stream to get a full state frame. Keep the latest frame while the fetch is in progress.
3. Switch to the validated complete configuration and its matching state together. Keep the current page when its ID still exists, else open Home. Controls need a healthy stream, matching active revision, fresh widget state, and the permission hint. A command pending for an old revision stops driving the current UI.
4. Treat a closed or unhealthy stream as disconnected. Start with one heartbeat every 15 seconds and reconnect after 45 seconds without an authenticated frame, subject to kiosk validation. Reconnect with backoff. After a transport failure or failed upgrade, probe the session route to distinguish an ordinary outage from explicit revocation.

For offline startup, cache the display shell and assets using a service worker, and store the validated configuration plus saved provider reports in an IndexedDB record scoped to the pairing and revision. Save a new layout only when it can render completely. Cache reported values for matching instances only. Mark them Stale while offline and show Unavailable if no saved value exists. Keep display actions disabled, and keep provider credentials, optimistic values, and command progress outside offline storage.

On an authenticated revocation signal or a confirmed `PAIRING_REVOKED` response, clear that pairing's cached pages and values, discard its pending state, close the stream, and return to pairing. The server invalidates the old credential and disconnects live streams when a pairing is revoked or replaced. Keep enough server-side information to identify a revoked credential when it reconnects. A browser that cannot reach Haku learns about a revocation when communication resumes. Re-pairing must never load another pairing's cached content.

## 5. Light command from tap to reported result

```json
{
  "commandId": "demo-command-1",
  "revisionId": "display-revision-7",
  "instanceId": "kitchen-light-widget",
  "action": "setPower",
  "args": { "isOn": true }
}
```

1. The display immediately shows the requested state on the control, retaining the last reported value separately. Start with a 300 ms delay before showing Pending. Suppress repeat taps on that control while a command is unresolved. Keep the status indicator based on reported data.
2. Haku validates the session, active revision, declared action and argument, and the exact grant for the current bound resource. Derive the target from the published instance. Serialize the final check and dispatch decision against publication and grant changes for that display, then release that coordination before waiting for Home Assistant. A command already handed to the provider may finish after a subsequent grant change.
3. Reject stale revisions with `409 REVISION_CHANGED`, missing control grants with `403 CONTROL_DENIED`, and an unavailable provider with `503 RESOURCE_UNAVAILABLE`. Allow one outstanding command per resource in this slice. Use `409 COMMAND_IN_PROGRESS` for a concurrent request. Scope deduplication to the pairing plus client-generated command ID and reject reuse of the ID with a different body. A short-lived in-process record is enough for the MVP service; the display never automatically retries an ambiguous command or queues commands offline.
4. Accept with `202 {commandId, status: "accepted"}`. The Home Assistant adapter uses explicit on/off actions and reads reported state through its provider connection. An HTTP acknowledgment allows the display to track the request; it doesn't establish the device state. On success or disagreement, send the current provider report in `display.state` before sending the matching `command.result` to the submitting pairing. A fast result can arrive before the HTTP acknowledgment; a terminal result takes precedence. Ignore results for command IDs the current app is no longer tracking.
5. A fresh observation after dispatch settles as `confirmed` if it matches the requested state. If an event has not confirmed the state, attempt a bounded provider read before the confirmation window closes. A fresh read that differs at settlement is `different`. Explicit provider rejection is `failed`. Without a fresh report after about five seconds, settle as `unconfirmed`, remove the optimistic value, show that the result couldn't be confirmed, and refresh the reported state. Confirming a state doesn't prove which actor changed it. A definitive HTTP rejection removes the optimistic value. If the HTTP response is lost, wait briefly for the matching result and resync if it never arrives. A disconnect or revision change discards local pending feedback and recovers from current provider state.

Example terminal result, queued after the state frame above:

```json
{
  "version": 1,
  "seq": 13,
  "type": "command.result",
  "revisionId": "display-revision-7",
  "commandId": "demo-command-1",
  "outcome": "confirmed"
}
```

Provider API references: [Home Assistant WebSocket API](https://contributors.home-assistant.io/core/internals/websocket-api/) and [light actions](https://www.home-assistant.io/integrations/light/#list-of-actions). Browser origin handling follows [WebSocket origin considerations](https://www.rfc-editor.org/rfc/rfc6455.html#section-10.2).

## 6. First development slice and acceptance checks

Build in this order: (1) shared schemas, placement validation, fixture data, and the shared renderer; (2) PostgreSQL draft/publication, owner setup, and display pairing; (3) the display stream and offline cache; (4) the Home Assistant adapter and command flow. Verify local and linked OIDC sign-in, the reference HTTPS deployment, and the real light before calling the MVP complete.

| Scenario | Pass condition |
| --- | --- |
| Publish and race | An invalid layout keeps the prior revision active. If revisions B and C arrive while B is loading, a late response for B cannot replace C, and B's values cannot alter C's widgets. |
| Keep navigation | The same page ID stays open after an update. Removing it sends the browser to the new Home. Publishing replaces page order and Home together. |
| Offline restart | The reference browser restarts without Haku, opens the cached page, and shows its last reported light value as Stale. An unconfirmed optimistic value cannot appear in the cache. |
| Rebind and permission | A stale command cannot reach the adapter after the widget is rebound. A current revision with no grant is denied. A copied widget starts without a control grant. |
| Command feedback | Quick confirmation produces no Pending flash. Slow confirmation displays Pending. A conflicting observation or timeout corrects the optimistic display and shows the outcome. |
| External change and reconnect | An external Home Assistant change updates the widget. Interrupt either connection and confirm controls stay disabled until Haku has current configuration and fresh provider state. |
| Launch and re-pair | Pair with the Studio link. Reopen both the permanent address and the original startup link on the paired browser, including during an outage. Try the consumed link in a fresh browser and verify it cannot pair. Redeem a fresh link for the same display and verify the publication is preserved and the prior browser loses access. |
| Revocation and route isolation | An outage preserves the matching display's offline data. Explicit revocation clears cached pages and values and returns the old browser to pairing. A different display ID in the URL never opens another pairing's live or cached pages. |

Keep the exact heartbeat and command timings tunable until tested on the reference display. The checkpoint defines the first slice; public SDK compatibility, extension packaging and execution, and later layout families remain separate design work.
