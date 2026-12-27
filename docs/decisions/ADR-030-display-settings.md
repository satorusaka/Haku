# ADR-030 · Display settings live on the server

**Status** · Accepted by the project owner on 29 November 2026. Server storage implemented in [HAK-125](https://linear.app/haku-displays/issue/HAK-125); the display and Studio in HAK-127 and HAK-128 ([HAK-110](https://linear.app/haku-displays/issue/HAK-110)). Answers the open device settings question in the [display system](../architecture/display-system.md#page-ownership-and-device-settings). For widget format 3, saver artifact compatibility is amended by [ADR-042](ADR-042-widget-sdk-v3.md).

## Context

Brightness, fill, orientation and idle return are stored in the kiosk browser today. The browser is disposable: replacing it or clearing its storage loses those settings, even though the display record survives re-pairing.

## Decision

All settings are stored on the server for each display, and a replacement browser for the same display gets them when it pairs. They can be changed on the device's settings page ([ADR-029](ADR-029-display-navigation.md)) and in Studio. The device caches them for offline use, but changing a setting needs a connection.

| Group | Settings |
| --- | --- |
| Appearance | Appearance, surface and rendering mode ([ADR-027](ADR-027-display-appearance.md)); key colour; corners; gutters ([ADR-028](ADR-028-display-zoom.md#gutters)); the display-wide background; zoom, shown read-only ([ADR-028](ADR-028-display-zoom.md)) |
| Screen | Brightness; night dimming (dim to a set level between sunset and sunrise); calibration. (Orientation was removed on 19 December 2026: a display always shows the layout matching its screen's shape.) |
| Behaviour | Idle return; Smart rotate ([ADR-026](ADR-026-smart-rotate.md)); Low power |
| Security | Whether the household's settings PIN is on (set in Studio's Settings, [ADR-029](ADR-029-display-navigation.md)) |
| About | Display name, server, connection, version and last update; reload, check for update, unpair |

- **Screen saver** shows a Full Page widget chosen for the display after a chosen idle time. It is off by default, and a touch dismisses it. Because it reuses Full Page widgets ([ADR-031](ADR-031-widget-sdk-and-style-system.md)), there is no separate screen saver style.
- **Low power** replaces Glass blur with a solid scrim, reduces transitions to quick fades, caps re-renders at once a second and loads smaller images. It also turns on while the browser reports reduced motion.
- **Calibration** is stored on the server too. If a device reports a different viewport from the stored calibration, it shows the Calibration notice and scales uniformly until it is recalibrated.
- **Amended 6 December 2026.** Studio's settings sheet and the display's Settings page use the same sections in the same order: Appearance, Background, Screen, Behaviour, Security, and on the display About. Each section is one card of rows. Low power is in Behaviour, and so is the screen saver. On the display, Calibrate is a row in Screen, and Reload and Unpair are rows in About with the server and version. The display can change the background's type, colour and shader. Images are uploaded and picked in Studio: on the display, Image stays in the type list and points there, and a chosen image is shown read-only.
- Screen saver and night dimming ship in the first release.
- **Amended 17 December 2026 (doc 35, HAK-379).** The screen saver setting is retired. A Full Page Home does the same job: after the idle time the display returns Home and rests there in the widget's ambient variant, and the first touch only wakes it. Stored settings drop `screenSaver` when read.
- Changes are audited.
- **Amended 30 November 2026.** The display-wide background moved from the draft into these settings, so it changes live like the theme; page backgrounds stay in the layout and apply on publish. Fill screen was retired: calibration fits the grid to the screen, so a second fit option was redundant. Stored settings drop it when read.

## Alternatives

- **Keep screen settings on the device.** This avoids a round trip, but the settings are lost whenever the browser changes, which is a common way kiosks fail.

## Consequences

- The existing local keys (`haku-brightness`, `haku-fill`, `haku-orientation`, `haku-idle-return`) migrate to the server on the first connection after an upgrade and are then removed.
- Display settings join the display API, the snapshot and the OpenAPI. Studio adds a display settings panel.
