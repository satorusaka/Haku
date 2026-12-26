---
title: Full pages and covers
description: Widgets that take the whole screen, and ones that appear for an event.
---

## Full pages

A `page` layout fills the screen. Split it by orientation, and by size for very small or large screens: `page/portrait`, `page/compact`, `page/expanded/landscape`.

Use sizes to show more or less, not to change type sizes. The page's zoom scales the type, and zooming in can move a page to a smaller size. If that size had smaller type, zooming in would make the page smaller.

```ts example="full-page" sizes="page"
import { clock, level, setting, shader, stack, text, textSetting, widget } from 'haku-sdk/widgets'

const settings = { greeting: textSetting('Greeting', 'Good morning') }
const face = (size: number) => stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 12, fill: true },
  text(setting(settings, 'greeting'), 'title', { size: 24, weight: 'light' }),
  text(clock.shortTime, 'body', { size, weight: 'thin', trim: 'cap' }),
  level(text(clock.dateWords, 'body', { size: 18 }), 'secondary'))

export default widget('demo.welcome', '1.0.0', 'Welcome', [], {
  'page/landscape': { background: shader('meshGradient'), root: face(160) },
  'page/portrait': { background: shader('meshGradient'), root: face(96) },
}, settings)
```

| `background` | Behind the page |
| --- | --- |
| `'page'` | The page's own wallpaper. The default |
| `'theme'` | Plain, dark or light |
| `shader(preset, { colors })` | A moving gradient: `meshGradient`, `grainGradient`, `warp` or `dotOrbit` |

Without colours, a shader uses the key colour. `imageColors(field)` takes them from a picture, and `colorFrom(field)` from one colour.

While nobody touches the display, a layout's `ambient` root shows instead, if it has one. Leave the controls out of it.

## Covers

A cover appears over the pages when something happens, such as music starting. Any widget with a page can be one: say which event it presents, and Haku fills the input with the thing the event is about.

```ts example="cover" sizes="page"
import { countdown, dismissCover, icon, image, imageColors, input, label, modify, clip, frame, presents, shader, stack, text, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')
const root = stack({ axis: 'vertical', justify: 'between', fill: true },
  stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 32, fill: true },
    modify(image(player.field('artwork'), icon('music_note', undefined, 64), 'Cover', 1), frame({ width: 240, height: 240 }), clip(16)),
    stack({ axis: 'vertical', align: 'start', gap: 8 },
      text(player.field('title'), 'title', { size: 40, lines: 2 }), label(player.field('artist')))),
  stack({ axis: 'horizontal', justify: 'between' }, countdown(), dismissCover('Close')))

export default widget('demo.playing', '1.0.0', 'Now playing', [player], {
  page: { padding: 32, background: shader('meshGradient', { colors: imageColors(player.field('artwork')) }), root },
}, {}, undefined, undefined, undefined, [presents('media.playing', player)])
```

`countdown()` and `dismissCover()` draw nothing when the widget is used as a page. [Events](../modules/live.md#events) lists what can bring up a cover.

## Complications

A complication is a small reading, such as the next sunset, that a page shows in a slot. The Owner chooses which goes where.

```ts
import { defineComplication, fmt, concat, sun } from 'haku-sdk/widgets'

export default defineComplication({
  key: 'demo.sunset', release: '1.0.0', title: 'Sunset', shape: 'inline',
  content: {
    icon: 'wb_twilight',
    text: fmt.time(sun.nextSetting),
    spoken: concat('Sunset at ', fmt.time(sun.nextSetting)),
    short: 'Sunset',
  },
})
```

`short` shows in small slots, and while there is no value. A page declares its slots after the drawer, `{ top: slotDeclaration(['inline', 'text']) }`, and places one with `slot('top')`. A row or column that holds only empty slots is left out, so the page closes up.
