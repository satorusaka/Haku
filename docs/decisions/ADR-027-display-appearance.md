# ADR-027 · Display appearance: theme, surface and rendering mode

**Status** · Accepted by the project owner on 29 November 2026. Decided in [HAK-107](https://linear.app/haku-displays/issue/HAK-107); implemented in HAK-126, HAK-127 and HAK-128. Supersedes the per-page surface choice and the Hardware name in the [design direction](../design/direction.md).

## Context

The design direction picks a surface (Hardware or Glass) for each page and has no rule for light and dark. Widgets from extensions need to fit every display, the way iOS widgets fit the Home Screen in light, dark and tinted modes. Display settings are stored on the server ([ADR-030](ADR-030-display-settings.md)).

## Decision

Each display has these appearance settings. They're stored on the server and can be edited in Studio and on the device:

| Setting | Options | Page override |
| --- | --- | --- |
| Appearance | Light, Dark, Automatic | No |
| Surface | Glass, Solid | Yes |
| Rendering mode | Full colour, Tinted | Yes |
| Key colour and corner scale | As in the design direction | No |

- **Solid** replaces the name Hardware and keeps its chassis tiles and readout wells. Glass is unchanged and follows the [Glass scrim rules](../design/handoff/glass-scrim.md).
- **Automatic** switches between Light and Dark at sunrise and sunset, which the server calculates from a household location the Owner sets. Without a location, each display uses custom switch times in the household time zone. (Amended on 30 November 2026: Home Assistant's `sun.sun` is not used.)
- **Tinted** draws every widget from a luminance ramp of the key colour. Author colours lose their hue, and nodes marked as accents take the key colour ([ADR-031](ADR-031-widget-sdk-and-style-system.md)). **Full colour** keeps author palettes.
- A page can override the surface and the rendering mode. A page can't override Light or Dark, because swiping between pages of different brightness looks like a fault.
- Changing a display's appearance setting applies without republishing. A page override is part of the draft and applies when the display is published (amended on 30 November 2026). Studio previews use the same settings.

## Alternatives

- **Everything per page.** This is flexible, but light and dark pages mixed on one screen look like a fault.
- **Everything per display.** This is simpler, but it rules out glass photo pages beside solid control pages, and colourful pages beside tinted ones.

## Consequences

- The renderer takes appearance, surface and rendering mode as inputs for every widget. Widget packages must work in every combination ([ADR-031](ADR-031-widget-sdk-and-style-system.md)).
- Low power ([ADR-030](ADR-030-display-settings.md)) replaces Glass blur with a solid scrim.
- Update the design direction, the Haku DS libraries and the Display Runtime design: rename Hardware to Solid, and add the Automatic schedule and Tinted mode.
