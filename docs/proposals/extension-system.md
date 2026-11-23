# Haku Extensions delivery plan

**Status** · Proposed for repository review. See [ADR-020](../decisions/ADR-020-extension-system.md).

## First release

The Owner discovers, installs, configures, updates and removes extensions in Studio. A release contains declarative widgets, one read-only declarative HTTP connector, or both. Widget definitions come from the existing validated widget format and bind to typed capabilities. The Owner shares resources with a Space. Editors can bind and publish widgets in their assigned Spaces. An extension can be installed once and its connector configured for multiple independent provider connections. Published displays use their normal runtime and offline behavior.

Use one curated GitHub catalog and optional Owner-added public repository URLs. The catalog lists publisher repositories. Each publisher owns versioned releases with a manifest declaring stable namespaced ID, publisher/source, release version, Haku compatibility, contents and artifact digests. Studio shows the source and distinguishes curated from custom. The installation records the source, version and verified digests so a catalog refresh, repository rename or conflicting ID cannot silently replace an installed package.

## Sketch design and handoff

| Surface | Screens, interactions and states |
| --- | --- |
| Extensions | Browse and Installed, category/search, curated versus custom source, add repository, empty and catalog-offline states. Installed content stays manageable offline. |
| Extension details | Publisher/repository, version, compatibility, included widgets and integrations, install preview, success, malformed package and incompatible release. |
| Integration setup | Configured connections, endpoint and masked token, test connection, initial data, invalid configuration, auth/provider failure, stale and recovered state. Use existing resource sharing. |
| Widget authoring and display | Bundled widgets in the picker, compatible resource selection, missing connection/share, Editor bind and publish. Show loading, live, stale, unavailable and recovered states on the 800 × 480 Display Runtime. |
| Lifecycle | Installed version and update availability, compatibility and affected displays before activation/removal, rollback, conflict and failed update recovery. Show how Owners reach each action and what Editors see when a resource is unavailable to their Space. |

Use the existing Sketch design system and approved Studio navigation. Deliver linked Owner and Editor flows, reusable states and an annotated handoff. Walk through a real bundle shape from discovery to a published display. Production implementation uses the approved React foundations in [ADR-017](../decisions/ADR-017-production-frontend.md).

## Server and SDK work

### Catalog, manifests and lifecycle

- Publish a versioned manifest and catalog schema, author validator, sample repository and release instructions. Separate catalog metadata fetching from validation and activation. Cache discovery metadata; outages leave installed releases usable.
- Add Owner-only operations in the v1 OpenAPI for sources, catalog details, install preview/activation, installed versions, update, rollback and removal impact. Return specific compatibility, artifact and source errors. Record consequential operations through the existing audit mechanism.
- Fetch bounded artifacts from supported GitHub locations, verify the exact digest and source, and reject ID conflicts and unsupported contracts. Stage and validate the complete release before activation. Preserve the active version on failure, retain one known working rollback version, and serialize competing lifecycle changes. Reuse widget compatibility checks and prevent removal while a release is needed by an active published display. Surface affected connections and displays.
- Persist the installed source, release and connection identities with forward migration and documented backup/restore behavior. Test artifact mismatch, unavailable catalog, concurrent updates, rollback and upgrade without broken bindings.

### Read-only HTTP connector

- Add Owner-only configuration and connection testing with one Owner-approved endpoint and optional provider-scoped token per configured instance. Keep secrets server-side, protect stored tokens using the existing credential model and exclude them from package metadata, responses and logs. Restore follows the existing credential reset boundary.
- Support scheduled HTTP GET of bounded JSON, field extraction, list-to-resource mapping using stable provider keys, and fixed numeric conversions such as bytes to GiB. Start with `sensor.number.v1`. Package contents declare structured mappings. Haku owns scheduling and applies request deadlines, response and concurrency limits, backoff, TLS validation and destination restrictions. Reuse existing connection and destination policy where it fits and cover legitimate Owner-approved private endpoints and isolation from unintended destinations.
- Feed normalized catalog entries and observations into the existing resource, Space-share and freshness paths. Make IDs stable across compatible releases, handle resource retirement and avoid applying observations from an old connection or release. Report health and stale/unavailable state consistently to Studio and displays.
- Provide a deterministic provider fixture and a sample metrics bundle. Verify configuration, bad credentials, unavailable provider, destination checks, stable IDs, stale/recovery transitions, permissions, reconnect and compatible upgrades and rollback.

## Delivery order and acceptance

| Work | Linear |
| --- | --- |
| Sketch flows and handoff, in parallel with the catalog and manifest contract | [HAK-88](https://linear.app/haku-displays/issue/HAK-88/design-the-studio-extensions-workspace-in-sketch) |
| Catalog, author tooling and release lifecycle | [HAK-89](https://linear.app/haku-displays/issue/HAK-89/define-the-extension-catalog-manifest-and-install-lifecycle) |
| Read-only connector and sample bundle | [HAK-90](https://linear.app/haku-displays/issue/HAK-90/run-read-only-declarative-http-integrations) |
| Production Studio implementation and paired-display verification after design and server work | [HAK-91](https://linear.app/haku-displays/issue/HAK-91/build-and-verify-the-studio-extensions-workflow) |

Release acceptance is an Owner installing a versioned integration-and-widget bundle entirely in Studio, configuring its provider and sharing one resource. An assigned Editor can bind the resource and publish it to a paired display. Verify stale state and recovery, an incompatible update leaving the current release active, and successful rollback without rebinding. Capture evidence from PostgreSQL and the provider fixture, the production Studio flow and the 800 × 480 reference display.

## Roadmap

- Add declarative write actions once there is a concrete action to verify end to end under [ADR-018](../decisions/ADR-018-integration-write-policy.md), including revocation before dispatch.
- Revisit OAuth refresh, streaming, discovery and multi-step requests when multiple providers justify a shared connector feature.
- Revisit Studio-installed executable adapters when a useful adapter needs custom code and independent deployment is a material obstacle. Test Wasmtime, isolated processes or containers against the same author workflow and isolation criteria before selecting a runtime. The [external adapter protocol](server-v1/realtime.md#external-adapters) continues to support operator-deployed executable integrations. [HAK-87](https://linear.app/haku-displays/issue/HAK-87/evaluate-a-managed-host-for-executable-community-adapters)
