# Working on Haku

- Start at the [documentation index](docs/index.md). Read the relevant architecture or SDK specification and the [decision log](docs/decisions/README.md) before changing behavior or public contracts.
- For the first display slice, use the [MVP data and message contracts](docs/proposals/mvp-data-and-message-contracts.md) and its acceptance scenarios alongside the accepted decisions.
- For Studio, Display Runtime, or widget UI, start with the [design index](docs/design/README.md) and [implementation handoff](docs/design/handoff/README.md). Keep design work aligned with the accepted architecture and MVP contracts.
- In Studio, use the official Coss UI registry and preserve its generic component styling and behavior. Use Haku DS and Haku Flows for the documented Haku patterns and workflow composition. Apply Jade through the dedicated primary CTA variant. Follow the [visual approval gate](docs/design/validation.md#studio-visual-approval) before wider rollout.
- Keep Coss components and theme CSS out of Display Runtime and the shared renderer, including widgets inside Studio previews. Follow the [Display Runtime design](docs/design/display-runtime.md) for those surfaces.
- Treat accepted repository specifications and ADRs as authoritative. Use discussions as input for a proposed change. Check the status of each design before relying on it.
- Preserve the accepted display behavior in the [display system](docs/architecture/display-system.md). Review the [component framework](docs/architecture/component-framework.md) and [public SDK direction](docs/sdk/overview.md) when changing rendering or extensions.
- Follow the preferred direction of a shared public SDK and declarative presentations for ordinary components. Surface any need for a new public rendering capability in the SDK design.
- When changing authoring operations, review the [MCP design](docs/architecture/mcp-authoring.md) and keep the Studio and MCP paths aligned with the shared presentation contract.
- Raise conflicts between code and specification in the change description. For a significant design change, propose an ADR and update the affected specifications when the decision is accepted. Link to the canonical design instead of copying it here.
- Keep code and documentation changes together when they affect a contract. Verify the affected behavior using the repository's available checks and report any checks that could not run.
