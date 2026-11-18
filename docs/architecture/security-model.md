# Security model

**Preferred direction.** The installation tracks human and display identities separately. Server-side authorization governs administration, display data, action execution, and extension capabilities. Local credentials and OIDC (for example, Authentik) are candidates. Role mapping, display pairing and revocation, and default display permissions are open.

| Boundary | Intended control |
| --- | --- |
| Display browser | Trusted Haku code renders validated presentation documents and only receives data needed for the display. Provider credentials stay on the server side. |
| [MCP authoring](mcp-authoring.md) | Authorize the delegated actor and target resources at the application boundary. Agent publication requires a user grant for one reviewed revision and its affected displays, including for shared definition updates. The server requires a new grant if the revision or affected display set changes. Draft authoring and device action execution are separate privileges. |
| Action invocation | The server authenticates the display and resolves targets from the stored component binding before validating and authorizing an action. |
| Community adapter | Executable adapters need explicit capabilities and limits for credentials, network destinations, files, platform APIs, CPU, and memory. The concrete process or container model is open. |
| Build and installation | Treat third-party build scripts as executable code. Any platform-managed build needs isolation from trusted services and credentials. Signing can verify origin or integrity. |
| Advanced custom UI | A future proposal would need a separate isolation boundary and a constrained host protocol. |

The display renderer should bound document size, depth, expression complexity, collection size, chart data, and media references. Validate primitive and property types, bindings, actions, footprints, and slots before rendering. Ordinary presentations use structured data with no arbitrary HTML, JavaScript callbacks, or unrestricted CSS. TypeScript and JavaScript worker threads alone cannot provide the required isolation.

See the [SDK presentation specification](../sdk/presentation.md), [action contract](../sdk/actions-and-permissions.md), and [packaging proposal](../sdk/extension-packaging.md).
