# Domain model

This is the preferred conceptual model. Storage schema, identifiers, and ownership APIs remain open.

| Entity | Responsibility and relationship |
| --- | --- |
| Installation | Owns configuration, identities, registered displays, installed extensions, and integration instances. |
| User | Human identity for administration or delegated access. Local credentials and OIDC are candidate authentication options. |
| Space | Optional grouping for displays and resources. Integration instances can remain installation-wide. Inheritance and default bindings are open. |
| Display | Has a profile, its own page set and order, a designated Home page, and runtime settings. |
| Display profile | Records calibrated CSS viewport, orientation, grid, and relevant physical or interaction characteristics. |
| Page | Holds component instances and one or more layout variants. Page assignment and reuse mechanics remain open. |
| Layout variant | Holds placements keyed to the page's existing instance IDs for one orientation. |
| Component definition | Declares reusable configuration, bindings, presentations, compatibility, and actions. |
| Component instance | Holds a definition reference, instance settings, and resource bindings shared across that page's variants. |
| Integration instance | Configures a particular connection and provides typed resources, fields, actions, and events. |
| Background source | Provides visual content independently of component placements. |
| Theme | Describes the platform visual rules applied to pages and components. |
| Context rule | Connects an event and conditions to a permitted display action. Scope and precedence are open. |

The [MCP authoring proposal](mcp-authoring.md) adds a page draft and a custom component definition authored inside the installation. A draft has its own revision and can reference installed definitions alongside custom ones. Custom definition ownership and sharing policy remain open.

For example, a Home page can contain one temperature instance bound to a room sensor. Its two orientation variants refer to the same instance at different positions. Updating that instance's binding affects both variants. The profile still owns the calibrated geometry used for each orientation. See the [display system](display-system.md) and [component framework](component-framework.md).
