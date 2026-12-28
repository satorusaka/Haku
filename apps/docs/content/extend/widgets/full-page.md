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

List it in `haku.config.ts`, beside the widgets. An extension with complications needs `haku: '0.3.0'`:

```ts
export default defineExtension({
  // …
  haku: '0.3.0',
  widgets: [board],
  complications: [sunset],
})
```

The Owner finds it in the picker under the integration it reads, once for each of its resources, with its value now.

`short` shows in small slots, and while there is no value. Fixed words, numbers and times must fit at their widest. A text of any length, such as a title, is cut to the room that is left.

`fmt` also writes the time left, a time elsewhere, and words that depend on [conditions](index.md#references). The icon can follow data too:

```ts
import { clock, defineComplication, fmt, iconWhen, input } from 'haku-sdk/widgets'

const lock = input('lock', 'demo.lock.v1')
const locked = [{ field: lock.field('locked'), equals: true }]

export default defineComplication({
  key: 'demo.lock', release: '1.0.0', title: 'Lock', shape: 'inline', inputs: [lock],
  content: {
    icon: iconWhen(locked, 'lock', 'lock_open'),
    text: fmt.when(locked, 'Locked', 'Open'),
    spoken: fmt.when(locked, 'The door is locked', 'The door is open'),
    short: 'Lock',
  },
})
```

`pick` finds the first item of a list that meets some conditions, such as the next event:

```ts
const calendar = input('calendar', 'calendar.events.v1')
const next = pick('next', calendar.field('events'), item => [{ field: item.start, after: clock.now }])
```

Pass it in `picks: [next]`, then read `next.item.title`, or `next.count` for how many there are.

A text setting called `label` and an icon setting called `icon` start as the resource's own, and the Owner can change them. `preview` gives the data that Studio shows it with. A tap does nothing yet.

A page declares its slots after the drawer, `{ top: slotDeclaration(['inline', 'text']) }`, and places one with `slot('top')`. A row or column that holds only empty slots is left out, so the page closes up.
