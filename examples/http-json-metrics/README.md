# Sample storage metrics extension

The bundle contains a declarative widget and a read-only JSON connector. Both releases extract numeric measurements from the same fixture. Release 1.1.0 changes the reported field and widget title while retaining the widget key and provider keys. The paired display keeps its existing widget instance, resource ID, and Space share.

## Validate the release

Install the Haku workspace dependencies and use Node 24.

```sh
node examples/http-json-metrics/validate-release.mjs examples/http-json-metrics/releases/1.0.0/haku-extension.json
node examples/http-json-metrics/validate-release.mjs examples/http-json-metrics/releases/1.1.0/haku-extension.json
node examples/http-json-metrics/validate-release.mjs --schema manifest
node examples/http-json-metrics/validate-release.mjs --schema connector
node examples/http-json-metrics/validate-release.mjs --schema widget
node examples/http-json-metrics/validate-release.mjs --schema catalog
```

The validator checks the exact file bytes and existing widget contract. Its JSON Schema output covers document structure. Run the validator for checks involving multiple files or references.

## Publish to a repository you control

1. Copy the files inside `releases/1.0.0` to the root of a public GitHub repository. Change the example `repository` value in `haku-extension.json` to its lowercase `owner/repo`.
2. If you edit a widget or connector JSON file, replace its SHA-256 in the manifest using `shasum -a 256 <file>`. Validate the complete release directory again before committing.
3. Tag that commit `v1.0.0`. Publish a GitHub release if the version should be discoverable via the custom repository's latest release. Repeat with the 1.1.0 release files and tag.
4. Add the public repository via the Owner sources API, or put the sample catalog file at the root of a curated repository with the real source and version. Point `HAKU_V1_EXTENSION_CATALOG` at the curated repository's GitHub URL.

The sample repository names are placeholders.

## Run the metrics provider

Set `HAKU_METRICS_HOST` to a private LAN IP address that Haku can reach, then run:

```sh
node examples/http-json-metrics/provider.mjs
```

The default port is 8780 and the endpoint is `/metrics`. Use `HAKU_METRICS_PORT` to override the port and `HAKU_METRICS_TOKEN` to require a bearer token. In Haku, supply the full endpoint and set `allowPrivateEndpoint` when testing or configuring that connection. Install the release, test the connection, share either resource into a Space, and bind the installed storage widget to it. The sample provides both fields needed to test update and rollback. [API and operator guide](../../docs/sdk/extensions.md)
