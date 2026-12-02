# Backgrounds and themes

## Backgrounds

**Confirmed.** Backgrounds are a [separate platform capability](../decisions/ADR-005-backgrounds.md) and have no grid footprint. They are configured independently of the components rendered above them.

**Confirmed (HAK-126, 30 November 2026).** A display has a display-wide background in its settings (`settings.background`, [ADR-030](../decisions/ADR-030-display-settings.md)), which changes live without publishing. Each page can override it (`page.background`, where null follows the display); page backgrounds are part of the draft and apply when the display is published. Revisions published before 30 November 2026 may still hold the old `configuration.background`, which is ignored. A page can also override the display's surface and rendering mode (`page.appearance`, [ADR-027](../decisions/ADR-027-display-appearance.md)).

| Kind | Fields |
| --- | --- |
| Solid colour | `color` |
| Image | `imageId` of an uploaded background image, `fit` (fill or fit), `focus` (0–1 on each axis, kept in view when cropped), `dim` (0–80%) |
| Shader | A Paper Shaders `preset` (mesh gradient, grain gradient, warp or dot orbit), `colors` (2–4, or null for a ramp of the display key colour) and `speed` (0–2) |

**Images.** Anyone signed in can upload JPEG, PNG, WebP or AVIF up to 20 MiB. The server never keeps the upload: it applies the orientation, removes metadata and stores WebP renditions at 640, 1280, 1920 and 2560 px wide (never enlarged), in PostgreSQL so backup and restore cover them, under a 1 GiB household cap. Displays use the smallest rendition that covers the screen, and the 640 px one in Low power. A paired display can load only images its active revision shows, and caches them for offline use. An image can't be deleted while a draft or active revision shows it, and images uploaded more than 30 days ago that nothing refers to are removed by maintenance. HEIC isn't accepted because the image library the server uses can't decode it.

**Shaders** are capped at 30 fps, show a still frame in Low power, under reduced motion and behind the screen saver, and fall back to their first colour without WebGL.

Gradients, slideshows (an album or Immich) and external image providers such as Wallhaven remain candidates. An extension can contribute a [background provider](integration-system.md) independently of its widgets; provider contracts remain open.

## Themes and component surfaces

The preferred theme system owns typography, color, spacing, radius, elevation, state treatment, and touch target expectations. Components describe semantic emphasis and structure. The renderer applies theme rules across first-party and community components.

The design direction uses two surface modes, Hardware and Glass, chosen per page; LCD is deferred. Glass readability over images uses a per-tile adaptive scrim with an opaque fallback (proposed). Display Runtime and the shared widget renderer use the Haku Display values in the [token handoff](../design/handoff/tokens.json). Studio's Coss theme is scoped to its application UI. Light and dark appearance and the readability thresholds need validation on real screens.

The design direction uses Phosphor (MIT) in Regular and Fill, behind Haku's own icon names ([ADR-034](../decisions/ADR-034-phosphor-icons.md)). Check small-size legibility on the reference display as icons are added, and draw any missing smart-home glyph in Phosphor's style rather than mixing sets. Scoped custom CSS is a future proposal with isolation, reset, and compatibility questions.

See the [design direction](../design/direction.md) for theme roles and display surfaces, the [Glass scrim rules](../design/handoff/glass-scrim.md) for readability over images, and [visual validation](../design/validation.md).
