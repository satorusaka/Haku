# Extension packaging

**Proposed flow.** TypeScript authoring source is built into presentation documents, validated, packaged, installed with any required approval, and registered for runtime use. A package may contain a manifest, component and configuration definitions, compiled presentations, data and action contracts, assets, compatibility metadata, and optional adapter code. Widget definitions use [package format version 2](presentation.md#package-format-version-2) under [ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md). An extension that defines its own capabilities validates its widgets against them. Signing policy, distribution, approvals and upgrades remain open.

The preferred separation is between declarative packages, which can use already installed capabilities, and packages that supply executable adapters. The display browser consumes validated documents through Haku's renderer. A community adapter needs a restricted host with explicit capabilities. The same adapter contract can support trusted built-ins and isolated community adapters. See the [security model](../architecture/security-model.md).

Candidate package responsibilities include schema and validation, authoring builders, compiler, trusted renderer, test fixtures and previews, and integration contracts. The package names, npm scope, exports, and code ownership boundaries remain proposals. The schema should have its own compatibility version. Developers should use public exports and declare required versions or capabilities.

First-party extensions can live in the monorepo and still release independently. Community extensions can live in independent repositories and use compatible packages. Package discovery and a marketplace are future work.
