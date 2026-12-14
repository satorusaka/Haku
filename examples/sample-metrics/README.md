# Sample storage metrics extension

The bundle contains a declarative widget and [extension code](../../docs/sdk/runtime-modules.md) that reads numbers from a JSON endpoint on your network. Both releases read the same fixture. Release 1.1.0's module reports another field (`availableBytes` instead of `freeBytes`) and changes the widget title, while keeping the widget key and the resource keys. A paired display keeps its widget instance, resource ID and Space share across the update.

The module, `runtime.js`, is plain JavaScript with no imports, so it needs no build step. It reads `{ "volumes": [{ "id", "label", "freeBytes", "availableBytes" }] }` from the address the Owner types, sends the token as a bearer token only to that address, and reports each volume's value in GiB as `sensor.number.v1`. A failed read keeps the last values, which go stale; a volume that disappears reads as unavailable. Until HAK-235 this sample used a declarative HTTP JSON connector, which Haku no longer accepts.

## Validate the release

Install the Haku workspace dependencies and use Node 24.

```sh
node examples/sample-metrics/validate-release.mjs examples/sample-metrics/releases/1.0.0/haku-extension.json
node examples/sample-metrics/validate-release.mjs examples/sample-metrics/releases/1.1.0/haku-extension.json
node examples/sample-metrics/validate-release.mjs --schema manifest
node examples/sample-metrics/validate-release.mjs --schema widget
node examples/sample-metrics/validate-release.mjs --schema catalog
```

The validator checks the exact file bytes and existing widget contract. Its JSON Schema output covers document structure. Run the validator for checks involving multiple files or references.

## Try the module against the provider

Set `HAKU_METRICS_HOST` to a private LAN IP address that Haku can reach, then run the fixture provider:

```sh
HAKU_METRICS_HOST=192.168.1.20 HAKU_METRICS_TOKEN=fixture-token node examples/sample-metrics/provider.mjs
```

The default port is 8780 and the endpoint is `/metrics`. Use `HAKU_METRICS_PORT` to override the port. Then run the module on your machine, as Haku would:

```sh
echo '{ "address": "http://192.168.1.20:8780/metrics", "token": "fixture-token" }' > settings.json
npm run runtime:dev -- examples/sample-metrics/releases/1.1.0 --settings settings.json
```

## Publish to a repository you control

1. Copy the files inside `releases/1.0.0` to the root of a public GitHub repository. Change the example `repository` value in `haku-extension.json` to its lowercase `owner/repo`.
2. If you edit the widget JSON or `runtime.js`, replace its SHA-256 in the manifest using `shasum -a 256 <file>`. Validate the complete release directory again before committing.
3. Tag that commit `v1.0.0` and publish a GitHub release. Repeat with the 1.1.0 release files and tag.
4. Add the public repository in Studio's Extensions, or put the sample catalog file at the root of a curated repository with the real source and version. Point `HAKU_V1_EXTENSION_CATALOG` at the curated repository's GitHub URL.

Install the release (Studio asks you to allow its code), then choose Add integration and Sample storage metrics, and enter the metrics address and token. Bind the installed storage widget to either resource. [Extension guide](../../docs/sdk/extensions.md)

The sample repository names are placeholders.
