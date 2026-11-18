# Working on Haku

- Start at the [documentation index](docs/index.md). Read the relevant architecture or SDK specification and the [decision log](docs/decisions/README.md) before changing behavior or public contracts.
- For the first display slice, use the [MVP data and message contracts](docs/proposals/mvp-data-and-message-contracts.md) and its acceptance scenarios alongside the accepted decisions.
- For Studio, display, or widget UI, read the proposed [design language](docs/design/README.md). Keep it aligned with the accepted architecture and MVP contracts.
- Treat accepted repository specifications and ADRs as authoritative. Use discussions as input for a proposed change. Check the status of each design before relying on it.
- Preserve the accepted display behavior in the [display system](docs/architecture/display-system.md). Review the [component framework](docs/architecture/component-framework.md) and [public SDK direction](docs/sdk/overview.md) when changing rendering or extensions.
- Follow the preferred direction of a shared public SDK and declarative presentations for ordinary components. Surface any need for a new public rendering capability in the SDK design.
- When changing authoring operations, review the [MCP design](docs/architecture/mcp-authoring.md) and keep the Studio and MCP paths aligned with the shared presentation contract.
- Raise conflicts between code and specification in the change description. For a significant design change, propose an ADR and update the affected specifications when the decision is accepted. Link to the canonical design instead of copying it here.
- Keep code and documentation changes together when they affect a contract. Verify the affected behavior using the repository's available checks and report any checks that could not run.
