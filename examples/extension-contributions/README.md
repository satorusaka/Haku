# Example contributions extension

This example is a complete extension that defines its own capability. It works offline, and it is the groundwork for the GitHub contributions reference widget.

- [`src/index.ts`](src/index.ts) defines the `example.contributions.calendar.v1` capability with `defineCapability`. Each report holds a login, a total and 53 weeks of daily counts. Its `refresh` action fetches the calendar again. The file also defines a widget with a 4×2 heatmap and a 2×2 total, each with a refresh button.
- [`release/`](release) holds the files an extension repository publishes: `haku-extension.json`, the capability file and the widget package. They are built from the source, so don't edit them by hand.
- [`adapter.mjs`](adapter.mjs) is an external adapter that speaks the [Haku adapter protocol](../../docs/proposals/server-v1/realtime.md#extension-capabilities). It serves made-up calendars for two people, `octocat` and `hubot`, and answers `refresh` with a new calendar.

Run these commands from the Haku checkout after `npm ci`, with Node 24.

## Preview and build

```sh
node packages/sdk/src/cli.ts preview examples/extension-contributions/src/index.ts
```

The preview generates a calendar from the capability's report schema, so the widget needs no sample data.

```sh
node examples/extension-contributions/build-release.mjs
node examples/http-json-metrics/validate-release.mjs examples/extension-contributions/release/haku-extension.json
```

`build-release.mjs` checks the source with the SDK, writes the capability and widget files into `release/`, and updates the digests in `haku-extension.json`. The validator runs the same checks as Haku's install. The example's tests fail if `release/` doesn't match the source.

## Try it in Haku

1. Copy the files in `release/` to the root of a public GitHub repository. Set `repository` in `haku-extension.json` to its lowercase `owner/repo`, then run the validator again. Tag the commit `v1.0.0`.
2. In Studio, add the repository as an extension source and install it.
3. Start the adapter where Haku can reach it, with a bearer token and a provider UUID that stays the same across restarts. It listens on port 8080; set `HAKU_CONTRIB_PORT` to change it.

   ```sh
   HAKU_CONTRIB_TOKEN=<token> HAKU_CONTRIB_PROVIDER_ID=<uuid> node examples/extension-contributions/adapter.mjs
   ```

   Haku only dials cleartext `ws://` to a Docker service name listed in `HAKU_V1_PRIVATE_ADAPTER_HOSTS`, as with the [external sensor example](../external-sensor/README.md). Run the adapter as a service on a private network shared with Haku, such as `contributions-adapter`, and add that name to the variable. Elsewhere, put it behind TLS and use `wss://`.
4. In Studio, add an external adapter with `ws://contributions-adapter:8080/adapter` and the token, and choose **Example contributions** as the extension it provides. Its catalog lists **octocat** and **hubot**.
5. Add the **Contributions** widget to a display, bind it to either person and publish. Pressing refresh on the display shows a new calendar once the adapter answers.

Only a connection linked to the extension can feed its widget. [Extension capabilities](../../docs/sdk/extensions.md#capabilities) · [Define a capability](../../docs/sdk/getting-started.md#define-a-capability)
