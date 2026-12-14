# Haku SDK

See the [v3 UI contract](v3/README.md) for the isolated SDK redesign.

**Preferred direction.** First-party and community extensions share the public SDK, component contracts, primitives, validation, and state model. First-party widgets should exercise public capabilities instead of relying on private presentation features. Trust and deployment policy can differ for executable adapters. Core infrastructure such as display pairing and authorization remains internal.

Ordinary component authors choose standard templates or compose approved primitives using TypeScript builders. The builders generate versioned, serializable documents for the trusted renderer. Integration authors implement provider contracts that supply typed resources, events, and actions. An extension using existing capabilities might consist entirely of presentation documents, configuration, and assets.

[MCP authoring](../architecture/mcp-authoring.md) uses the shared presentation contract for reusable components created inside an installation. The SDK also supports extensions that package and distribute components or integration adapters.

| Specification | Scope |
| --- | --- |
| [Presentation](presentation.md) | Definitions, primitive composition, bindings and expressions, and validation |
| [Actions and permissions](actions-and-permissions.md) | Structured invocation and server authorization |
| [Extension packaging](extension-packaging.md) | Artifacts, compatibility, and executable adapter boundaries |
| [Developer tooling](developer-tooling.md) | Preview, validation, and reference components |

Schema syntax, builder signatures, names, and package boundaries are provisional. See the [presentation runtime proposal](../proposals/presentation-runtime.md) for concrete examples and acceptance questions.

See the [Server v1 extension package guide](extensions.md) for GitHub releases and validation, and the [extension code guide](runtime-modules.md) for connecting a service.
