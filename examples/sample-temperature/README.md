# Sample temperature readout extension

The smallest extension that reads a service: one declarative widget that shows a labelled number, and [extension code](../../docs/sdk/runtime-modules.md) that reads a single temperature from a thermometer on your network. The Studio rehearsal lists this release in a curated catalog, installs and connects it through Studio's Extensions and Integrations screens, then adds its widget from the picker, binds and publishes it, and checks it live, stale and recovered on a paired display.

`runtime.js` reads `{ "temperature": <°C> }` from the address the Owner types. It reads once when it starts, so a wrong address fails the connection test, and then every 15 seconds. A failed read keeps the last value, which goes stale. Until HAK-235 this sample used a declarative HTTP JSON connector, which Haku no longer accepts.

## Validate the release

```sh
node examples/sample-metrics/validate-release.mjs examples/sample-temperature/releases/1.0.0/haku-extension.json
```

If you edit the widget JSON or `runtime.js`, replace its SHA-256 in `haku-extension.json` with `shasum -a 256 <file>`.

## Run the provider

Set `HAKU_TEMPERATURE_HOST` to a private LAN address Haku can reach, then run:

```sh
node examples/sample-temperature/provider.mjs
```

The default port is 8781 and the endpoint is `/temperature`. Try the module with `npm run runtime:dev -- examples/sample-temperature/releases/1.0.0 --settings settings.json`, where `settings.json` holds `{ "address": "http://<host>:8781/temperature" }`. Publishing works as for the [storage metrics sample](../sample-metrics/README.md).
