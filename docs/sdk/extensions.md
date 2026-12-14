# Server v1 extension packages

An extension release contains widgets, capability definitions, one read-only JSON connector, or a combination of these. The Owner manages source and release lifecycle. Editors can publish compatible widgets with any enabled resource in their assigned Spaces. Installation records the source, commit, manifest hash and artifact hashes. [Widget and adapter contracts](../decisions/ADR-016-v1-extensions.md) · [Extensions delivery plan](https://github.com/satorusaka/Haku/pull/91)

## GitHub layout and verification

Use a public GitHub repository and publish a GitHub Release whose tag is `v<version>` for each release. Haku lists versions from published, non-draft Releases, so a bare tag isn't enough. Put `haku-extension.json` at the repository root. It declares manifest format 1, a stable namespaced package ID, the canonical lowercase `owner/repo`, a release version, Server major 1 compatibility, and relative JSON paths with SHA-256 digests. Widget keys must start with the package ID and a dot. Use the existing declarative widget schema. Use a new widget release ID whenever its content changes.

GitHub resolves the tag to a commit before Haku reads artifacts. The preview includes the repository's numeric GitHub ID, pinned commit, exact manifest digest and the verified package contents. Confirm the repository and those identifiers on install or update. A repository rename or different numeric ID must be reviewed separately. Haku checks artifact digests as integrity evidence for the selected source. Add only repositories you trust. [GitHub Git references](https://docs.github.com/en/rest/git/refs#get-a-reference) · [GitHub repository contents](https://docs.github.com/en/rest/repos/contents#get-repository-content)

Optionally set `HAKU_V1_EXTENSION_CATALOG` to a public GitHub repository URL. Haku reads `haku-catalog.json` from its default branch and caches discovery results. The catalog lists recommended public repositories and versions. Owners can add sources through the API with or without a curated catalog. A custom repository can publish a GitHub release to make its latest version discoverable. Owners can also inspect a specific tagged version.

For the Studio acceptance flow, set `HAKU_V1_EXTENSION_CATALOG=https://github.com/satorusaka/haku-extension-catalog` on a test instance. The catalog recommends `v1.1.0` of the sample storage metrics bundle. Use the tagged `v1.0.0` release to exercise an update to `v1.1.0` and rollback. [Public catalog](https://github.com/satorusaka/haku-extension-catalog) · [Metrics sample and provider](https://github.com/satorusaka/haku-sample-metrics)

## Capabilities

An extension can define capabilities under [ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md). List up to 8 capability files under `capabilities` in `haku-extension.json`, each with its path and SHA-256 digest like a widget. A capability file holds one definition in the [capability schema language](presentation.md#capability-schemas): its `name`, its `report` schema and its `actions`. Start the name with the package ID and a dot, and end it with a version, such as `example.github.contributions.v1`. A standard capability name can't be redefined.

Haku checks the extension's widgets against the standard capabilities and the release's own when it opens a release. A widget may also use a capability another installed extension defines. Install checks those against the installed extensions, so install the defining extension first. Imported widgets can use the capabilities of any installed extension.

A capability name belongs to the extension that first installs it and keeps the schema it was installed with. A later release must ship the same definition, or a new name with a higher version, such as `.v2`. Haku records the name even after a release drops it, so the name can't come back with a different schema. Haku refuses an update, rollback or removal that would remove a capability that an active widget or a published display still uses. It responds with `EXTENSION_CAPABILITY_IN_USE` and lists those widgets and displays.

To serve live data and actions for its capabilities, run an adapter that speaks the [Haku adapter protocol](../proposals/server-v1/realtime.md#extension-capabilities). Add it in Studio as an external adapter and choose the extension it provides. Only that connection's resources can be bound to inputs with the extension's capabilities. Haku checks each report against the capability's schema and drops one that doesn't match. The integration page shows how many it dropped.

### Adapter settings and the household location

An extension can ask Studio for what its adapter needs, so each household enters its own API key instead of baking one into the adapter. Add `adapter` to `haku-extension.json`:

```json
"adapter": {
  "household": true,
  "settings": [{ "key": "accountKey", "label": "LTA account key", "secret": true }]
}
```

- `settings` lists up to 8 fields. Each has a `key` (a lowercase letter, then letters and digits, up to 32), a `label` (up to 64 characters), and optional `secret` (default false), `required` (default true) and `maxLength` (1 to 512, default 256). When the Owner adds an external adapter and links it to the extension, Studio shows each one, a secret one as a password field. Haku stores the values encrypted, like the connection's token, and returns only whether a secret one is set. An edit may leave a setting out to keep its stored value, but only at the same endpoint: a new address needs secrets again. Values that don't fit the declaration are refused with `INVALID_ADAPTER_SETTINGS` (422), whose `issues` name each setting.
- A setting's `type` (HAK-233) decides how Studio asks for it and how the server checks it. Every type can have a `help` line shown under the field.

  | `type` | Studio shows | Extra fields | Value sent |
  |---|---|---|---|
  | `text` (default) | a text field, a password field when `secret` | `maxLength` | the text |
  | `choice` | a menu | `options` (2 to 32 of `{ value, label }`), `default` (an option's value) | the option's `value` |
  | `number` | a number field with its `unit` | `min`, `max`, `step`, `unit` (up to 16 characters), `default` (a number) | decimal digits, such as `2.5` |
  | `toggle` | a switch | `default` (true or false; off without one) | `true` or `false` |
  | `address` | a text field for a URL or `host:port`, with a Test button when the runtime module reaches it as a `local` device | none | the address |

  Only `text` can be `secret`. A choice, number or toggle the Owner leaves alone takes its `default`. A runtime module reads a `number` as a number and a `toggle` as a boolean in `ctx.settings`; an external adapter gets every value as text in `hello`. A `local` device in the `runtime` block must name a `text` or `address` setting. The Test button calls `POST /api/v1/integrations/address-test`, which checks the address under the same rules as the module's requests, then opens a connection to it, without saving anything.
- `household: true` sends the household's location and time zone, as set in Studio's Settings page, or null while unset.
- Haku sends both in `hello` ([adapter protocol](../proposals/server-v1/realtime.md#external-adapters)). An adapter whose extension asks for neither, or that isn't linked to one, gets neither. Haku reconnects linked adapters when the household location or time zone changes.

Instead of running its own adapter, an extension can ship a module that Haku runs in its sandbox: see [Runtime modules](runtime-modules.md).

An adapter may also give each resource an `order` so Studio's pickers list them in its order, such as bus stops nearest the household first.

| Code | Meaning |
| --- | --- |
| `INVALID_EXTENSION_CAPABILITY` (422) | A capability file is invalid or misnamed. `issues` names the file and field. |
| `INVALID_EXTENSION_ARTIFACT` (422) | A widget is invalid, including one that uses a capability that isn't installed. `issues` names the widget and field. |
| `EXTENSION_CAPABILITY_CONFLICT` (409) | Another extension already owns a capability name in this release. |
| `EXTENSION_CAPABILITY_CHANGED` (409) | The release changes the schema of a capability Haku already has. |
| `EXTENSION_CAPABILITY_IN_USE` (409) | The change would remove a capability that widgets or displays still use. |
| `EXTENSION_LINK_UNSUPPORTED` (422) | Only an external adapter can be linked to an extension. |
| `RUNTIME_CONSENT_REQUIRED` (422) | The release runs code on the server, and the install, or an update that widens its permissions, didn't allow it. |
| `INVALID_ADAPTER_SETTINGS` (422) | A required adapter setting is missing, or a value is too long, unknown or not storable. `issues` names each setting. |

## Owner API

Use the same-origin authenticated API. The OpenAPI document specifies request and response shapes. [OpenAPI](../proposals/server-v1/openapi.json)

| Method and path under `/api/v1/extensions` | Purpose |
| --- | --- |
| `GET /catalog` | Browse curated and custom repositories with the curated availability status. |
| `GET /sources`, `POST /sources`, `DELETE /sources/{sourceId}` | List sources, add a verified public GitHub URL, or remove it from discovery. |
| `GET /catalog/release` | Inspect a repository's recommended, latest, or explicitly versioned release. |
| `GET /installed`, `GET /installed/{packageId}` | Read the local installation and retained rollback metadata. |
| `POST /installed` | Install using the preview's repository, version, GitHub ID, commit and manifest digest. |
| `GET /installed/{packageId}/release`, `PUT /installed/{packageId}/release` | Preview an update and apply it with the preview identifiers and expected active version. |
| `POST /installed/{packageId}/rollback` | Activate the retained local release using the expected active version. |
| `GET /installed/{packageId}/impact`, `DELETE /installed/{packageId}` | See attached connections and affected published displays, or remove an unused extension. |

The package lifecycle validates all artifacts before staging. Activation republishes affected displays atomically after checking layout and binding compatibility. A failed update preserves the active release and the rollback release. An extension keeps one locally activatable rollback version. Installed metadata, the active widget definitions, running connections, and local rollback work during a GitHub outage. Remove dependent published uses and configured connections before uninstalling. Use the extension lifecycle for its managed widgets.

## Read-only HTTP JSON

An Owner configures one endpoint per connection. Test it at `POST /installed/{packageId}/connections/test`, create it at `POST /installed/{packageId}/connections`, and read or reconfigure it at `/installed/{packageId}/connections/{integrationId}`. The destination remains fixed for the connection's identity. Use a new connection for a different endpoint. Supply a bearer token if required. Haku encrypts the configuration credential using its existing connection credential mechanism. Document and configure tokens separately from package files.

Public endpoints require HTTPS and public DNS addresses. Explicitly approved LAN endpoints use private IP literals and support HTTP or HTTPS. Prefer HTTPS for credentials. Haku pins the checked destination for each direct GET, validates TLS, rejects redirects, blocks loopback and link-local addresses, and bounds response size, runtime and polling concurrency. Installations restored from backup retain connection and resource identities. Re-enter the token or confirm the tokenless setup and enable the connection after recovery.

Format 1 accepts a single numeric field with a static key or a JSON array that maps objects to keyed resources. Select fields using arrays of property names and numeric indexes. A list response can contain up to 100 entries. Keys must be unique and stable across reports. A complete list defines the current catalog. A null measurement is unavailable, and a failed poll leaves the last value stale while Haku reconnects. Conversion can preserve the value, convert bytes to GiB, or convert milliseconds to seconds. Credentials, hosts and URL paths come from Owner configuration.

An update with active connections must preserve the connector's capability and identity selection. Keep the static key or the list path and key path stable. A renamed label or new numeric value field can preserve published bindings if the provider returns the same keys. The connector reports `sensor.number.v1`, and paired displays receive the normal typed observation through their Space share. [Sample bundle](../../examples/http-json-metrics/README.md)
