# Security model

**Preferred direction.** The installation tracks human and display identities separately. Server-side authorization governs administration, display data, action execution, and extension capabilities. The MVP supports local owner sign-in and optional OpenID Connect (OIDC) linking. Broader roles and permissions remain open.

| Boundary | Intended control |
| --- | --- |
| Display browser | Trusted Haku code renders validated presentation documents and only receives data needed for the display. Provider credentials stay on the server side. |
| [MCP authoring](mcp-authoring.md) | Authorize the delegated actor and target resources at the application boundary. Agent publication requires a user grant for one reviewed revision and its affected displays, including for shared definition updates. The server requires a new grant if the revision or affected display set changes. Draft authoring and device action execution are separate privileges. |
| Display pairing | A browser at `/display` asks to be added and shows a short code. The code grants nothing by itself: the Owner approves it in Studio, and only the browser holding that request's secret can collect the pairing, like a TV sign-in code. Collecting it pairs the browser under a display identity separate from the owner. Unauthenticated requests are rate-limited per address and capped at 20 waiting. |
| Action invocation | The server checks the authenticated display, the revision sent by the browser, the widget instance in the active publication, and that the bound resource's action is one the widget's validated definition declares. Publishing derives these action bindings; the connection's write policy (device control on or off, [ADR-018](../decisions/ADR-018-integration-write-policy.md)) decides whether any command reaches the provider. Reject stale revisions. |
| Extension code | Runs as a sandboxed runtime module ([ADR-041](../decisions/ADR-041-sandboxed-extension-code.md)): QuickJS in WebAssembly inside one restricted Node process per runtime connection, with memory and CPU budgets, a server-side broker for declared hosts and Owner-typed LAN addresses, certificate pins, secret handles, and Owner consent that is asked again when an update widens access. Each connection's stored grant records what its Owner allowed (HAK-511). Haku has no other way to run or connect third-party integration code: external WebSocket adapters were removed in HAK-522. |
| Build and installation | Treat third-party build scripts as executable code. Any platform-managed build needs isolation from trusted services and credentials. Signing can verify origin or integrity. |
| Advanced custom UI | A future proposal would need a separate isolation boundary and a constrained host protocol. |

## MVP owner setup and sign-in

Under [ADR-013](../decisions/ADR-013-mvp-widget-format-and-identity.md), the first owner enters a one-time setup code from the server console and creates a local account in Studio. The server also logs a link with the code after the `#`, so the code never reaches a proxy's request log, and Studio removes it from the address bar. While there is no owner, anyone who can reach Studio may ask for a new code once the last one has expired. The code is only written to the console, never returned, and requests are rate limited. The signed-in owner can explicitly link an OIDC identity. Local sign-in remains available if the provider is unreachable. Both methods resolve to the same Haku owner account. Identify a linked OIDC identity by issuer and subject, as described in [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html#ClaimStability). The owner grants display permissions through Haku.

## MVP display sessions

The recommended [pairing flow](../decisions/ADR-009-mvp-display-lifecycle.md) uses an expiring single-use link and an explicit redemption step. The launch address identifies a display. The server-side pairing authorizes access to its pages and actions. The issued display session survives restarts until the owner revokes or replaces it. Replacing a browser preserves the display record and publication while invalidating the prior session. A revoked session cannot fetch new content or issue actions. When Haku confirms revocation, the browser clears the pairing's cached pages and widget values and returns to pairing. A connection failure alone retains the cache for offline use. See [ADR-012](../decisions/ADR-012-mvp-display-contract.md).

The [MVP deployment](../decisions/ADR-010-mvp-platform.md) uses the owner's trusted HTTPS reverse proxy. Device identity and permission checks stay in Haku for both the live update connection and HTTP command requests.

The display renderer should bound document size, depth, expression complexity, collection size, chart data, and media references. Validate primitive and property types, bindings, actions, footprints, and slots before rendering. Ordinary presentations use structured data with no arbitrary HTML, JavaScript callbacks, or unrestricted CSS. TypeScript and JavaScript worker threads alone cannot provide the required isolation.

See the [SDK presentation specification](../sdk/presentation.md), [action contract](../sdk/actions-and-permissions.md), and [packaging proposal](../sdk/extension-packaging.md).
