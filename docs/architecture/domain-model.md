# Domain model

This is the preferred conceptual model. Storage schema, identifiers, and ownership APIs remain open.

| Entity | Responsibility and relationship |
| --- | --- |
| Installation | Owns configuration, identities, registered displays, installed extensions, and integration instances. |
| User | Human identity for administration or delegated access. The first owner has a local login and can explicitly link an OpenID Connect identity to the same account. |
| Space | Optional grouping for displays and resources. Integration instances can remain installation-wide. Inheritance and default bindings are open. |
| Display | Has a profile, its own page set and order, a designated Home page, and runtime settings. Pages, order, and Home selection publish together. |
| Display session | A browser pairing scoped to a display. It survives restarts until the owner revokes or replaces it. A replacement session retains the display and its publication. |
| Published display revision | One complete active configuration for a display at a time. Live values carry its revision, and a command identifies the revision visible when the user acted. |
| Display profile | Records calibrated CSS viewport, orientation, grid, and relevant physical or interaction characteristics. |
| Page | Belongs to one display and holds component instances and layout variants. Copying creates a separate page and instances on the destination display. |
| Layout variant | Holds placements keyed to the page's existing instance IDs for one orientation. |
| Component definition | Declares reusable configuration, bindings, presentations, compatibility, and actions. |
| Component instance | Holds a definition reference, instance settings, and resource bindings shared across that page's variants. A light control grant applies to a specific display, instance, and bound light. |
| Integration instance | Configures a particular connection and provides typed resources, fields, actions, and events. |
| Background source | Provides visual content independently of component placements. |
| Theme | Describes the platform visual rules applied to pages and components. |
| Smart rotate signal | Media playing or a calendar event starting, derived by the server from capability reports. It rotates displays whose pages hold a matching widget ([ADR-026](../decisions/ADR-026-smart-rotate.md)). |

A custom component created by a user or agent is a reusable definition. Pages on different displays can reference the same definition through separate instances with their own settings and bindings. A display draft can reference custom or installed definitions from its pages. The [MCP authoring proposal](mcp-authoring.md) describes agent access to that authoring workflow. Published instances follow the active definition through their stable reference. The previous published definition is retained for rollback. Sharing permissions, the compatibility check details, and update delivery remain open.

For example, a Home page can contain one temperature instance bound to a room sensor. Its two orientation variants refer to the same instance at different positions. Updating that instance's binding affects both variants. The profile still owns the calibrated geometry used for each orientation. See the [display system](display-system.md) and [component framework](component-framework.md).
