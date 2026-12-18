# Glossary

| Term | Meaning |
| --- | --- |
| Installation | One independently deployed Haku server and its resources. |
| Space | Optional grouping for displays or resources, such as a room. |
| Display | A registered device or browser runtime with its own configuration and pages. |
| Display request | A browser at `/display` asking to be added, shown by its six-character code until the Owner adds it or turns it away. |
| Kiosk address | `/display`, the one address every kiosk opens; its pairing says which display it is. |
| Display profile | A display's calibrated viewport, orientation, grid, and interaction characteristics. |
| Page | A navigable screen belonging to or assigned to a display. Home is the designated page for that display. |
| Layout family | A general placement model, such as Grid, Composed, Full Page, or Split. The four families are the preferred direction. |
| Layout variant | The configuration for laying out one page in one orientation. |
| Footprint | A placement's dimensions in grid cells. A size class such as XS is a label for a footprint or presentation size. |
| Component definition | A reusable contract for settings, bindings, actions, and supported presentations. |
| Component instance | One configured use of a component definition on a page. |
| Presentation | A component's renderable composition for a specific space, slot, or interaction use. |
| Complication | A compact semantic component that can expose a slot-compatible presentation. |
| Widget | A general-purpose component for information, controls, or visualizations. |
| Full Page layout | A layout that contains one primary, full-screen component. |
| Full Page component | A component suited to the Full Page layout, potentially with named complication slots. A clock face is one example. |
| Integration instance | A configured connection to a particular external service. |
| Resource | An individual item exposed by an integration, such as a specific light. |
| Capability | A typed contract for fields, actions, or events exposed by a resource or adapter. |
| Background source | A provider of page background content, separate from component placement. |
| Theme | Platform-owned visual rules for typography, spacing, color, and surfaces. |
| Smart rotate | The server showing a display the page with a Media or Calendar widget while something plays or an event starts ([ADR-026](decisions/ADR-026-smart-rotate.md)). It replaced Context rules. |
| Data state / action state | Data state describes availability or freshness. Action state describes an invocation's progress or result. They can change independently. |

See the [domain model](architecture/domain-model.md) for ownership and relationships.
