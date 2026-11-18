# Backgrounds and themes

## Backgrounds

**Confirmed.** Backgrounds are a [separate platform capability](../decisions/ADR-005-backgrounds.md) and have no grid footprint. They are configured independently of the components rendered above them.

The preferred configuration model has a display default and an optional page override. Solid color, gradients, static images, Immich slideshows, and external image providers such as Wallhaven are candidates. An extension can contribute a [background provider](integration-system.md) independently of its widgets. Provider contracts, caching, and fallback behavior remain open.

## Themes and component surfaces

The preferred theme system owns typography, color, spacing, radius, elevation, state treatment, and touch target expectations. Components describe semantic emphasis and structure. The renderer applies theme rules across first-party and community components.

Card, Glass, and Clear are proposed surface treatments. A page default with a configurable component override has been discussed. Scrims, blur, contrast-aware text, backings, and safe zones can improve legibility over image backgrounds. Token names, light and dark appearance policies, and readability rules need validation on real screens.

Icon libraries remain unselected. Small-size legibility, visual weight, smart-home coverage, and redistribution terms matter to that choice. Scoped custom CSS is a future proposal with isolation, reset, and compatibility questions.

See the proposed [Design Language v0.1](../design/README.md) for candidate theme roles, display surfaces, and visual validation.
