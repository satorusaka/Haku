# Extension packaging

See the [widget SDK](widgets/README.md) for how widgets are written.

**Proposed flow.** TypeScript authoring source is built into presentation documents, validated, packaged, installed with any required approval, and registered for runtime use. A package may contain a manifest, component and configuration definitions, compiled presentations, data and action contracts, assets, compatibility metadata, and an optional runtime module. Widgets use widget format 1 under [ADR-042](../decisions/ADR-042-widget-sdk-v3.md) ([extension widgets](widgets/production.md#extension-widgets)). An extension can ship capability definitions next to its widgets. Haku registers each name for good and lets any widget use an installed extension's capabilities; see [Capabilities](extensions.md#capabilities). Signing policy remains open. To build a package, see [Make an extension with haku-sdk](../../apps/docs/content/extend/make-an-extension.md).

The preferred separation is between declarative packages, which can use already installed capabilities, and packages that supply executable adapters. The display browser consumes validated documents through Haku's renderer. A community adapter needs a restricted host with explicit capabilities. The same adapter contract can support trusted built-ins and isolated community adapters. See the [security model](../architecture/security-model.md).

Candidate package responsibilities include schema and validation, authoring builders, compiler, trusted renderer, test fixtures and previews, and integration contracts. Authors install one public package, `haku-sdk`; Haku's own `@haku/*` packages stay internal. The schema should have its own compatibility version. Developers should use public exports and declare required versions or capabilities.

Extensions that come with Haku live in [`extensions/`](../../extensions), built with the same SDK. Their built files are committed and ship in the server image, and the server makes them its active build at every start, so they update with Haku. Studio offers them as built in, and only Haku's repository may use an id that starts with `haku.`. After changing one, run `npm run haku -- build extensions/<name>`.

An extension whose data must be credited names the service in `credit: { label, url }`, which Studio links on the connection's page. A `weather.forecast.v1` report's `credit` shows the name on weather widgets. For a forecast somewhere else, such as a city the Owner added, the report's `timeZone` names that place's time zone, and widgets show its hours and days as clocks there do.

Community extensions can live in independent repositories and use compatible packages. Package discovery and a marketplace are future work.
