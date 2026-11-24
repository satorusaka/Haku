# Backgrounds and themes

## Backgrounds

**Confirmed.** Backgrounds are a [separate platform capability](../decisions/ADR-005-backgrounds.md) and have no grid footprint. They are configured independently of the components rendered above them.

The preferred configuration model has a display default and an optional page override. Solid color, gradients, static images, Immich slideshows, and external image providers such as Wallhaven are candidates. An extension can contribute a [background provider](integration-system.md) independently of its widgets. Provider contracts, caching, and fallback behavior remain open.

## Themes and component surfaces

The preferred theme system owns typography, color, spacing, radius, elevation, state treatment, and touch target expectations. Components describe semantic emphasis and structure. The renderer applies theme rules across first-party and community components.

The design direction uses two surface modes, Hardware and Glass, chosen per page; LCD is deferred. Glass readability over images uses a per-tile adaptive scrim with an opaque fallback (proposed). Display Runtime and the shared widget renderer use the Haku Display values in the [token handoff](../design/handoff/tokens.json). Studio's Coss theme is scoped to its application UI. Light and dark appearance and the readability thresholds need validation on real screens.

The design direction uses Hugeicons Stroke Rounded (free set, MIT). Small-size legibility, smart-home coverage and redistribution terms should be rechecked as icons are added. Scoped custom CSS is a future proposal with isolation, reset, and compatibility questions.

See the [design direction](../design/direction.md) for theme roles and display surfaces, the [Glass scrim rules](../design/handoff/glass-scrim.md) for readability over images, and [visual validation](../design/validation.md).
