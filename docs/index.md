# Haku documentation

Haku is a self-hosted platform for customizable smart displays. This is the initial design baseline. The specifications describe intended behavior, and current implementation status should be verified in the repository.

| Start here | What it covers |
| --- | --- |
| [Vision](vision.md) and [glossary](glossary.md) | Product goals, scope, and terminology |
| [Architecture overview](architecture/overview.md) and [domain model](architecture/domain-model.md) | System boundaries and resource relationships |
| [Display system](architecture/display-system.md) | Setup, publication, offline recovery, calibration, and layouts |
| [MVP decisions](decisions/ADR-009-mvp-display-lifecycle.md) and [platform choices](decisions/ADR-010-mvp-platform.md) | Display lifecycle, light control, backend, deployment, and transport |
| [Frontend and display authoring](decisions/ADR-011-mvp-frontend-display-authoring.md) | Browser stack, device settings, page copies, and declarative widgets |
| [Production frontend](decisions/ADR-017-production-frontend.md) and [Studio component system](decisions/ADR-022-studio-component-system.md) | React clients, Coss in Studio, the bespoke Display Runtime and shared widget renderer |
| [Display contract](decisions/ADR-012-mvp-display-contract.md) | Published revisions, offline values, command feedback, and revocation |
| [Widget format and identity](decisions/ADR-013-mvp-widget-format-and-identity.md) | MVP composition, owner sign-in, and display session lifetime |
| [Design](design/README.md) | Design direction for Studio, displays and widgets. For implementation, start at the [design handoff](design/handoff/README.md). |
| [Component framework](architecture/component-framework.md) | Components, presentations, compatible placements, and state |
| [Integrations](architecture/integration-system.md) and [Smart rotate](architecture/context-engine.md) | Provider contracts and signal-driven page changes |
| [Backgrounds and themes](architecture/visual-system.md) and [security model](architecture/security-model.md) | Visual policy and trust boundaries |
| [MCP authoring](architecture/mcp-authoring.md) | Agent-created pages, layouts, and shared presentations |
| [Self-hosted deployment](deployment/README.md) | How the services fit together, building from source, releases and acceptance checks |
| [MVP development handoff](proposals/mvp-data-and-message-contracts.md) | Versioned data, HTTP and WebSocket messages, and first-slice acceptance checks |
| [Server v1 architecture proposal](proposals/server-v1/README.md) | Requirements, APIs, data, security, deployment, and release gates for review |
| [Architecture review](proposals/implementation-readiness.md) | Open decisions and checks for the first development slice |
| [Widget SDK](sdk/widgets/README.md) | UI contract, conformance vectors and milestone boundaries |
| [SDK overview](sdk/overview.md) | Public contracts, presentation design, packaging, and tooling |
| [Make an extension](../apps/docs/content/extend/make-an-extension.md) | Make, test and release an extension from an empty folder |
| [Runtime modules](sdk/runtime-modules.md) | Ship an integration that Haku runs in its sandbox (ADR-041) |
| [Decision records](decisions/README.md) and [presentation proposal](proposals/presentation-runtime.md) | Accepted design rationale and work awaiting validation |

## Source of truth

The documentation in this repository is the canonical project reference after review and acceptance. Chat and issue discussions are inputs to design. Architecture specifications describe intended system behavior, SDK specifications describe developer contracts, and accepted ADRs explain the decisions that govern them. Where implementation and specification diverge, record the discrepancy and agree on the change before treating either as a revised contract.

**Confirmed** records an explicit project-owner choice. **Preferred direction** identifies an architectural recommendation with details still to validate. **Proposed** labels a concrete candidate or illustrative design. **Open** identifies an unresolved decision. ADRs use their own [status lifecycle](decisions/README.md). Inclusion in a merged design document alone does not settle a proposal.

For a design change, read the existing specification, document the tradeoffs in a proposed ADR when warranted, get the decision reviewed, and update the relevant specification and cross-links. Keep superseded ADRs as history. Pages for people who run Haku or build extensions are in [apps/docs](../apps/docs/README.md), which is the documentation site. The website is in [apps/site](../apps/site/README.md). This folder is for people who work on Haku, and isn’t published.

The initial baseline draws from the project owner's architecture handoff dated 19 November 2026. The accepted records capture the explicit choices in that handoff. The design and SDK pages carry the remaining preferences and open questions.
