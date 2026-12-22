# Extension packaging

See the [v3 UI contract](v3/README.md) for the isolated SDK redesign.

**Proposed flow.** TypeScript authoring source is built into presentation documents, validated, packaged, installed with any required approval, and registered for runtime use. A package may contain a manifest, component and configuration definitions, compiled presentations, data and action contracts, assets, compatibility metadata, and an optional runtime module. Widget definitions use [package format version 2](presentation.md#package-format-version-2) under [ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md), or widget format 3 under [ADR-042](../decisions/ADR-042-widget-sdk-v3.md) for a format 3 server ([extension widgets](v3/production.md#extension-widgets)). An extension can ship capability definitions next to its widgets. Haku registers each name for good and lets any widget use an installed extension's capabilities; see [Capabilities](extensions.md#capabilities). Signing policy remains open. To build a package, see [Make an extension with haku-sdk](getting-started.md).

The preferred separation is between declarative packages, which can use already installed capabilities, and packages that supply executable adapters. The display browser consumes validated documents through Haku's renderer. A community adapter needs a restricted host with explicit capabilities. The same adapter contract can support trusted built-ins and isolated community adapters. See the [security model](../architecture/security-model.md).

Candidate package responsibilities include schema and validation, authoring builders, compiler, trusted renderer, test fixtures and previews, and integration contracts. Authors install one public package, `haku-sdk`; Haku's own `@haku/*` packages stay internal. The schema should have its own compatibility version. Developers should use public exports and declare required versions or capabilities.

First-party extensions can live in the monorepo and still release independently. Community extensions can live in independent repositories and use compatible packages. Package discovery and a marketplace are future work.
