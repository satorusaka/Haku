# Security model

**Preferred direction.** The installation tracks human and display identities separately. Server-side authorization governs administration, display data, action execution, and extension capabilities. Local credentials and OIDC (for example, Authentik) are candidates. Role mapping, display session lifetime and revocation mechanics, and broader permissions remain open.

| Boundary | Intended control |
| --- | --- |
| Display browser | Trusted Haku code renders validated presentation documents and only receives data needed for the display. Provider credentials stay on the server side. |
| [MCP authoring](mcp-authoring.md) | Authorize the delegated actor and target resources at the application boundary. Agent publication requires a user grant for one reviewed revision and its affected displays, including for shared definition updates. The server requires a new grant if the revision or affected display set changes. Draft authoring and device action execution are separate privileges. |
| Display pairing | Studio creates a one-time link and can encode it as a QR code. Redeeming it pairs the target browser under a display identity separate from the owner. |
| Action invocation | The server checks the authenticated display, the revision sent by the browser, the widget instance in the active publication, and the grant for its bound light. Reject stale revisions. A new binding requires a new grant. |
| Community adapter | Executable adapters need explicit capabilities and limits for credentials, network destinations, files, platform APIs, CPU, and memory. The concrete process or container model is open. |
| Build and installation | Treat third-party build scripts as executable code. Any platform-managed build needs isolation from trusted services and credentials. Signing can verify origin or integrity. |
| Advanced custom UI | A future proposal would need a separate isolation boundary and a constrained host protocol. |

For the [MVP pairing flow](../decisions/ADR-009-mvp-display-lifecycle.md), the recommended design is an expiring single-use link, an explicit redemption step, and a revocable display session that survives browser restarts. A revoked session cannot fetch new content or issue actions. When Haku confirms revocation, the browser clears the pairing's cached pages and widget values and returns to pairing. A connection failure alone retains the cache for offline use. See [ADR-012](../decisions/ADR-012-mvp-display-contract.md).

The [MVP deployment](../decisions/ADR-010-mvp-platform.md) uses the owner's trusted HTTPS reverse proxy. Device identity and permission checks stay in Haku for both the live update connection and HTTP command requests.

The display renderer should bound document size, depth, expression complexity, collection size, chart data, and media references. Validate primitive and property types, bindings, actions, footprints, and slots before rendering. Ordinary presentations use structured data with no arbitrary HTML, JavaScript callbacks, or unrestricted CSS. TypeScript and JavaScript worker threads alone cannot provide the required isolation.

See the [SDK presentation specification](../sdk/presentation.md), [action contract](../sdk/actions-and-permissions.md), and [packaging proposal](../sdk/extension-packaging.md).
