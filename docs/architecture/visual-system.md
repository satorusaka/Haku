# Backgrounds and themes

## Backgrounds

**Confirmed.** Backgrounds are a [separate platform capability](../decisions/ADR-005-backgrounds.md) and have no grid footprint. They are configured independently of the components rendered above them.

**Confirmed (HAK-126, 30 November 2026).** A display has a display-wide background in its settings (`settings.background`, [ADR-030](../decisions/ADR-030-display-settings.md)), which changes live without publishing. Each page can override it (`page.background`, where null follows the display); page backgrounds are part of the draft and apply when the display is published. Revisions published before 30 November 2026 may still hold the old `configuration.background`, which is ignored. A page can also override the display's surface and rendering mode (`page.appearance`, [ADR-027](../decisions/ADR-027-display-appearance.md)).

| Kind | Fields |
| --- | --- |
| Solid colour | `color` |
| Image | `imageId` of an uploaded background image, `fit` (fill or fit), `focus` (0–1 on each axis, kept in view when cropped), `dim` (0–80%), `blur` (0–100, a Gaussian blur of up to 4% of the image's drawn width; the server makes the blurred copy for displays, Studio previews it with CSS), and an optional `filter` (below) |
| Shader | A Paper Shaders `preset` (mesh gradient, grain gradient, warp or dot orbit), `colors` (2–4, or null for a ramp of the display key colour) and `speed` (0–2) |
| Photos | A photo selection: `source` (a connection's `integrationId`, `show` for collections or chosen photos, and the `picks` with their labels), `order` (shuffle, newest or oldest), `interval` (30 seconds to a day, 5 minutes by default) and `orientation` (`match` prefers photos shaped like the screen). Also `dim`, `blur` and `filter`, as for images |

**Images.** Anyone signed in can upload JPEG, PNG, WebP or AVIF up to 20 MiB. The server never keeps the upload: it applies the orientation, removes metadata and stores WebP renditions (quality 90, smart chroma subsampling) at 640, 1280, 1920, 2560 and 3840 px wide plus the image's own width when that falls between them (never enlarged), in PostgreSQL so backup and restore cover them, under a 1 GiB household cap. Displays send their screen size in device pixels and get the smallest rendition that covers it once cropped to fill; Low power sends CSS pixels. A paired display can load only images its active revision shows, and caches them for offline use. An image can't be deleted while a draft or active revision shows it, and images uploaded more than 30 days ago that nothing refers to are removed by maintenance. HEIC isn't accepted because the image library the server uses can't decode it.

**Image filters** (HAK-838). The `filter` of an image or Photos background is a Paper Shaders image filter: `preset` (paper, glass, halftone, dither or cmyk), `amount` (0–100, the strength of the paper, or the size of the glass, dots or pixels) and `colors` (the image's own, or two of the display key colour for halftone and dither; cmyk always prints in cyan, magenta, yellow and black). It goes over the blur and under the dim, and covers only the image, not the bars beside a fitted one. The display draws it once in the browser over the rendition it already loads, then shows a picture of it, so it costs nothing while it shows; filters draw one at a time. Low power draws it with fewer pixels. The plain image shows without WebGL 2 or when the filter can't be drawn. Bare tiles choose their text for the colours the filter leaves (`filteredColor`).

**Photos** (HAK-543) come from a connection whose extension [offers them](../sdk/runtime-modules.md#photos), such as an Immich server.

- Saving display settings or publishing a page records what the display shows. The server asks the extension for those photos and keeps the list: up to 5,000, checked every hour for collections. Chosen photos are listed once, and again only when the connection's settings or its extension change. If the service doesn't answer, the photos already listed stay, and Haku asks again in five minutes.
- Equal selections on one connection share a list. A list no display shows is removed.
- A display reads which lists it has in `GET /api/v1/runtime/settings`, reads each list in the order it plays, and loads photos at its screen size. It can load no other photos. Each display has its own shuffle, which holds still when photos join.
- Photos are fetched when a display first needs them, turned upright, stripped of metadata and made at the same widths and quality as uploaded images. They always fill the screen, cropped around the photo's own focus point or the centre. They are kept in a cache on disk, up to 2 GiB, least recently used first out, and not backed up.
- Editors can pick from any connection that offers photos. A connection can't be removed on its own while a display shows its photos, in a background or a widget (removing its extension clears them), and an extension update that drops a kind of pick in use is refused.

- Studio shows one photo in place of the slideshow: in the settings, on the editor's canvas and in page previews. It asks `POST /api/v1/photo-sources/{id}/preview` with the picks, saved or not, and gets up to one landscape and one portrait photo from each of the first 20, plus the picks that no longer exist. With a filter and a blur it loads that photo blurred by the server (`?blur=`), since the filter goes over the blur. Nothing is recorded, and the photos stay in the source's order.

On the display (HAK-546):

- The next photo loads and gives its average colour before it shows, so bare tiles take the right text colour with it. With a filter it is then drawn through it, out of sight (HAK-839); a photo whose filter can't be drawn shows as it is. It then fades in over the last one in 1.2 s on the compositor.
- Time counts only while the background is on screen and the pages rest. A page keeps its photo while you're away, and nothing changes during a swipe. A restart carries on with the photo it showed, or the next one if its time was up.
- The service worker keeps the photo on screen, the next 20 and the list. Out of reach of Haku or the photo source, the display goes round the photos it has. With none, it shows a gradient of the key colour.
- Low power changes photos every ten minutes at most, loads them at CSS-pixel size and cuts instead of fading. Reduced motion cuts too.

In Studio, **Show** says which: collections, or photos picked one by one from inside them or by searching. The two never mix. A single chosen photo stays still.

**Photos widgets** (HAK-548) play photos inside a tile by the same rules: the same selection, lists, cache and Studio controls, without `dim`, `blur` and `filter`. Each widget has its own list, timer and shuffle, `match` prefers photos shaped like its tile, and photos load at the tile's size. Haku's own Photos widget comes in any size from 2×2 to 8×6, with **Widget label** and **Date and place** off until the Owner wants them (HAK-727). The label goes above the date and place. Its Full Page size is the Photo frame: the place, date and time over its own photos or, with none chosen, over the page's Photos background. Extensions can make their own with a [photos setting](../sdk/widgets/README.md#photos).

**Shaders** are capped at 30 fps, show a still frame in Low power, under reduced motion and behind the screen saver, and fall back to their first colour without WebGL.

Gradients and wallpaper services such as Wallhaven remain candidates.

## Themes and component surfaces

The preferred theme system owns typography, color, spacing, radius, elevation, state treatment, and touch target expectations. Components describe semantic emphasis and structure. The renderer applies theme rules across first-party and community components.

The design direction uses two surface modes, Hardware and Glass, chosen per page; LCD is deferred. Glass readability over images uses a per-tile adaptive scrim with an opaque fallback (proposed). Display Runtime and the shared widget renderer use the Haku Display values in the [token handoff](../design/handoff/tokens.json). Studio's Coss theme is scoped to its application UI. Light and dark appearance and the readability thresholds need validation on real screens.

Display Runtime and shared widget previews use Material Symbols Rounded (Apache 2.0) behind Haku's own names. Studio chrome uses Hugeicons Free Stroke Rounded (MIT). Check small-size legibility on the reference display ([ADR-037](../decisions/ADR-037-split-icon-system.md)). Scoped custom CSS is a future proposal with isolation, reset, and compatibility questions.

See the [design direction](../design/direction.md) for theme roles and display surfaces, the [Glass scrim rules](../design/handoff/glass-scrim.md) for readability over images, and [visual validation](../design/validation.md).
