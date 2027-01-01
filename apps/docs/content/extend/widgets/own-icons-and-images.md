---
title: Your own icons and images
description: Icons any widget can use, and pictures for your own widgets.
---

An extension can add two kinds of artwork. Both are named `'<extension id>:<name>'`.

| | Icons | Images |
| --- | --- | --- |
| Colour | The widget's, like a Material Symbol | Their own |
| Who can use them | Any widget, and the Owner in Studio's icon picker | Only your extension's widgets |
| Files | SVG | PNG, WebP or SVG |
| For | Glyphs: a vehicle, a device, a simple logo | A logo in its brand colours, a badge |

## Icons

Put one SVG per icon in a folder, and name it in `haku.config.ts`:

```ts
export default defineExtension({
  id: 'example.buses',
  icons: 'icons',
  // …
})
```

```
icons/
  bus_double_deck.svg
  bus_double_deck.fill.svg   the filled version, optional
  bus_stop.svg
  icons.json                 labels and search words, optional
```

```json
{ "bus_double_deck": { "label": "Double-decker bus", "keywords": ["bus", "sbs"] } }
```

Without a label, Studio shows the name in words: `bus_stop` is "Bus stop". Without a filled version, the icon looks the same filled.

Then use it like any icon:

```ts
icon('example.buses:bus_double_deck', 'Bus', 24, bus.field('isFull'))
```

`haku build` turns each SVG into path data on a 24 × 24 grid. It refuses what an icon can't have, naming the file:

- strokes: outline them first (in Figma, Outline stroke)
- more than one colour, opacity, gradients, masks and filters
- text and embedded pictures
- `fill-rule="evenodd"`: reverse the inner path instead
- a viewBox that isn't square

Draw on Material's 24 × 24 grid with its 2-unit padding, and the icon sits with Material Symbols.

## Images

Put one picture per image in a folder, and name it in `haku.config.ts`:

```ts
export default defineExtension({
  id: 'example.buses',
  images: 'images',
  // …
})
```

```
images/
  operator.svg        or .png, .webp
  operator.dark.svg   for dark screens, optional
```

Show one with `image`, and say what to draw without it:

```ts
image('example.buses:operator', icon('directions_bus'), 'Operator', '2:1')
```

An image shows whole in its box. `haku build` draws an SVG into a PNG. Each file can be up to 1 MB and 2048 pixels a side, and Haku keeps a copy of at most 1024 pixels. A display gets up to 2 MB of images. Past that, widgets draw their fallback.

## Suggesting icons from a module

A module's resources can suggest one of your icons:

```ts
return stops.map(stop => ({ key: stop.code, label: stop.name, icon: 'example.buses:bus_stop', capabilities: ['example.buses.arrivals.v1'] }))
```

The testing kit refuses an icon your `icons` folder doesn't have.

## Updates

A release can drop an icon or an image. Haku still updates. Where the Owner picked a dropped icon, the widget's own icon comes back, and the update dialog says so first.

Both need Haku 0.4.0.
