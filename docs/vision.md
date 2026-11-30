# Product vision

Haku is an open-source, self-hosted platform for creating and managing widget-based interfaces on dedicated screens. A central browser-based studio lets owners configure each display independently. A small touchscreen might show room controls, a desk display might show a clock and calendar, and a wall display might show shared information or photos.

The primary experience is a calibrated page that fits the screen, with predictable placement and horizontal navigation. A visual editor should make ordinary configuration possible without writing HTML or CSS. Shared presentation contracts aim to give built-in and community components consistent styling, data states, and interactions.

Users can also direct agents to create pages and layouts through [MCP](architecture/mcp-authoring.md). Agents can reuse widgets or author custom components through the same presentation layer. Integrations remain the source of data and actions, and extensions provide distributable components and capabilities.

Haku is for personal installations and open-source distribution. The design should support extensions without assuming commercial SaaS infrastructure. Home Assistant is an integration candidate alongside other services. Haku owns its own layout and presentation architecture.

## Scope boundaries

- Fixed pages are the default display experience. Vertical page scrolling, automatic layout reflow, and automatic grid compaction are outside that model.
- Structured layouts are the standard option. A general freeform canvas or unrestricted visual HTML and CSS editor is outside the current design.
- Smart rotate shows the Media or Calendar page while something plays or an event starts ([ADR-026](decisions/ADR-026-smart-rotate.md)). Proximity-triggered automatic page switching is excluded.
- Ordinary third-party components should render through Haku's presentation contracts. Arbitrary browser code is outside that path.

See the [architecture overview](architecture/overview.md) and [decision log](decisions/README.md).
