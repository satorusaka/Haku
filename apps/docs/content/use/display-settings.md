---
title: Change how a display looks
description: Theme, colours, background, brightness and what the display does by itself.
---

Choose **Settings** on a display's page in Studio, or **Display settings** in the editor. The screen follows at once, without publishing.

![Display settings](pictures/display-settings-dark.webp)

## Appearance

| Setting | What it does |
| --- | --- |
| Theme | Light, dark, or **Auto**, which follows sunrise and sunset, or times you choose if the household has no location |
| Surface | **Glass** lets the background through. **Solid** doesn't. |
| Widget colour | **Tinted** draws every widget in the key colour |
| Key colour | The colour of clocks, switches and charts |
| Corners | How round the widgets are |
| Gutters | The space between widgets |

## Background

![An image as the background](pictures/display-background-dark.webp)

| Type | What it shows |
| --- | --- |
| Colour | One colour |
| Image | A picture you upload. Click it to choose what stays in view, and use **Dim** and **Blur** to keep widgets readable. **Filter** draws it as Paper, Fluted glass, Halftone, Dither or CMYK print. |
| Photos | Your photos from [Immich](integrations/immich.md), changing as often as you choose. They can have the same **Filter**. |
| Shader | Colours that move slowly |

A page can have [its own background](pages.md#give-a-page-its-own-look).

## Screen

**Night dimming** lowers the brightness after dark. **Brightness** and **Night level** dim what Haku draws. They don't change the screen's own backlight.

## Behaviour

![Behaviour of a display](pictures/display-behaviour-dark.webp)

**Return to Home** is how long the display waits before it goes back to the Home page.

For each of these, choose what the display does:

| When | At first |
| --- | --- |
| Media playing | Cover, while it plays |
| Event starting | Rotate, for the first 10 minutes of a calendar event |
| Smoke detected | Cover, on every display in the home |

- **Cover** shows it over the page.
- **Rotate** goes to a page that has a widget for it. Without one, nothing happens.
- **Off** does nothing. Only the Owner can turn **Smoke detected** off.

**Low power** turns off blur and most motion, for older tablets.
