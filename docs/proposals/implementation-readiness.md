# Architecture review and first development slice

**Status:** Proposed review agenda. Each item identifies a decision that affects development. Record agreed outcomes in the linked specification or an ADR.

## MVP development checks

The [MVP decisions](../decisions/ADR-009-mvp-display-lifecycle.md) cover the first complete path through Studio and a paired display. Start with the 800×480 reference device and a Grid page. Fixture data can exercise early rendering and failure cases. The MVP must also demonstrate the path on a real Home Assistant light.

| Area | Design work still needed | MVP check |
| --- | --- | --- |
| Setup and deployment | Define owner setup, workspace tooling, PostgreSQL migrations, and the reference HTTPS proxy configuration. See the [platform decision](../decisions/ADR-010-mvp-platform.md). | Run Fastify and PostgreSQL, verify Studio and the display work through the reverse proxy, and recover the saved configuration after a server restart. |
| Pairing and session | Define link expiry and redemption, session persistence, and revocation. See the [security model](../architecture/security-model.md). | Pair from the Studio link or QR code. Verify that the link only pairs once and that the browser reconnects under the same display identity. |
| Studio and publication | Define draft editing and preview, destination checks for independent page copies, and revision validation at publication. See the [display system](../architecture/display-system.md). | Copy a page to a second display and edit the copy without changing the source. Replace the current Home page in one publication. Verify that when the currently displayed page is removed, the display opens the new Home. Reject an invalid configuration without changing any live page or navigation. |
| Grid and presentation | Define coordinates, footprint validation, and the versioned primitives and bindings needed by the first widgets. See the [presentation specification](../sdk/presentation.md). | Render the same versioned light definition at 800×480 in Studio preview and on the display. Reject overlaps and preserve intentional gaps. Check that device settings open over the page and preview actions leave real devices unchanged. |
| Live status and control | Define adapter setup, resource identifiers, state freshness, WebSocket messages, and HTTP command outcomes. See the [integration system](../architecture/integration-system.md) and [action contract](../sdk/actions-and-permissions.md). | Observe an external state change, then verify fast confirmation, delayed Pending feedback, and timeout recovery for a light command. Reject a command from a stale revision, a read-only instance, or a rebound instance without a matching grant. |
| Offline recovery | Define cache storage, revision message fields, and how the server signals confirmed revocation. See the [display system](../architecture/display-system.md). | Disconnect Haku and restart the browser. Navigate the cached pages and verify that saved provider values are marked stale and controls stay disabled. Reconnect and restore controls only after the active layout and fresh state agree. Confirm revocation and verify cached pages and values are cleared and pairing is shown. |

## Decisions before exposing MCP to users

- **Publish grant.** An explicit grant covers one reviewed revision and its affected displays. Define how it expires and can be revoked. Verify that a draft-only agent cannot change a live display, a granted agent can publish the reviewed revision, and a changed revision or display set requires a fresh grant.
- **Custom definition lifecycle.** User and agent authored definitions must be reusable across pages. Decide how authorized authors discover, share, edit, and retire them. Verify that one compatible publication updates every published use. Try an incompatible update and confirm that all pages keep the prior definition and the affected pages are identified. Restore the immediately previous published definition in one action and verify that pages retain their existing settings, bindings, and placements. Specify compatibility details and what happens if current uses cannot render the previous definition.
- **Security and connection.** Choose a first transport and client target. Define actor and display grants, discoverable resource metadata, revocation, audit behavior, and how preview avoids exposing data beyond the recipient's access.
- **Authoring contract.** Settle the smallest discovery, validation, and save surface. Confirm schema discovery and error paths against an agent creating the [monitoring page](../architecture/mcp-authoring.md). Keep MCP and Studio on the same operations.

