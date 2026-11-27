# Sample temperature readout extension

The smallest read-only extension: one declarative widget that shows a labelled number, and a JSON connector that reads a single temperature from an HTTP endpoint. The Studio rehearsal lists this release in a curated catalog, installs and connects it through Studio's Extensions screens, then adds its widget from the picker, binds and publishes it, and checks it live, stale and recovered on a paired display.

## Validate the release

```sh
node examples/http-json-metrics/validate-release.mjs examples/http-json-temperature/releases/1.0.0/haku-extension.json
```

If you edit the widget or connector JSON, replace its SHA-256 in `haku-extension.json` with `shasum -a 256 <file>`.

## Run the provider

Set `HAKU_TEMPERATURE_HOST` to a private LAN address Haku can reach, then run:

```sh
node examples/http-json-temperature/provider.mjs
```

The default port is 8781 and the endpoint is `/temperature`. `HAKU_TEMPERATURE_TOKEN` requires a bearer token. Publishing works as for the [storage metrics sample](../http-json-metrics/README.md).
