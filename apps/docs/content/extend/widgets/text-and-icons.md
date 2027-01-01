---
title: Text, values and icons
description: Type, numbers with units, times, icons and pictures.
---

## Text

```ts example="text" sizes="4x3"
import { caption, input, label, level, paint, stack, text, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')

export default widget('demo.text', '1.0.0', 'Text', [player], {
  '4x3': stack({ axis: 'vertical', align: 'start', gap: 6 },
    caption('Caption'),
    text(player.field('title'), 'name'),
    text('Body text, which wraps to as many lines as you allow.', 'body', { lines: 2 }),
    label('A label, quieter than the text beside it'),
    level(text('Quieter still'), 'tertiary'),
    paint(text('In the key colour'), 'accent'),
    text('Your own type', 'body', { family: 'serif', size: 24, weight: 'light' }),
  ),
})
```

A role sets the size and weight: `name` or `title`, `body`, `label` and `caption`. The third argument changes them.

| Option | Values |
| --- | --- |
| `family` | `sans`, `rounded`, `serif` or `mono` |
| `size` | In units |
| `weight` | A name from `thin` to `black`, or a number |
| `width` | `compressed`, `condensed`, `normal` or `expanded`, for `sans` and `rounded` |
| `lines` | How many lines before the ellipsis |
| `trim: 'cap'` | Trims the box to the height of the capitals, to line up big numbers |

`marquee(node)` slides a line that is too long, from its start each time its page is shown. `joined(' · ', a, b)` leaves out the parts that are missing.

## Values

`value` shows a number, a time or a date, and rolls when it changes.

```ts example="values" sizes="4x3"
import { clock, input, stack, text, value, widget } from 'haku-sdk/widgets'

const power = input('power', 'sensor.number.v1')
const weather = input('weather', 'weather.forecast.v1')
const line = (name: string, node: ReturnType<typeof value>) => stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, text(name, 'label'), node)

export default widget('demo.values', '1.0.0', 'Values', [power, weather], {
  '4x3': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    line('scale', value(power.field('value'), { scale: 'm', unit: power.field('unit'), unitStyle: 'compact', digits: 1 })),
    line('digits: 0', value(power.field('value'), { digits: 0, unit: 'W' })),
    line("format: 'time'", value(weather.field('rainAt'), { format: 'time' })),
    line("format: 'relativeTime'", value(weather.field('rainAt'), { format: 'relativeTime' })),
    line('clock.shortTime', value(clock.shortTime)),
  ),
})
```

| Option | Does |
| --- | --- |
| `scale` | `s`, `m` or `l`: 24, 32 or 40 units |
| `unit`, `unitStyle: 'compact'` | The unit, and set small beside the number |
| `digits` | Decimals |
| `fallback` | Shown while there is no value |
| `words` | Words for a value: `{ on: 'Open', off: 'Closed', zero: 'Arriving' }` |
| `magnitude` | Leaves out the minus sign |

`format` reads an instant, such as an event's start:

| `format` | Shows |
| --- | --- |
| `time` | 19:00, or 7:00 pm |
| `relativeDay` | Today, Tomorrow, then the date |
| `relativeTime` | Today 15:00 |
| `day`, `weekday`, `hour`, `hourOfDay` | One part of it |

`format: 'duration'` shows a length of time. `direction: 'until'` counts down to an instant, and `'since'` counts up from one. Without a direction, the value is a number of seconds.

```ts
value(bus.field('next'), { format: 'duration', direction: 'until', style: 'minutes', unit: 'min', words: { zero: 'Arr' } })
```

| `style` | Shows |
| --- | --- |
| `words` | 2 hrs 21 mins, or days from a day on. The default |
| `largest` | 2 hrs |
| `minutes` | 141, a number that can take a `unit` |

## Icons

`icon` takes the name of any [Material Symbol](https://fonts.google.com/icons?icon.set=Material+Symbols), a size, and whether it is filled.

```ts example="icons" sizes="4x1"
import { disc, icon, input, paint, stack, widget } from 'haku-sdk/widgets'

const lamp = input('lamp', 'light.power.v1')

export default widget('demo.icons', '1.0.0', 'Icons', [lamp], {
  '4x1': stack({ axis: 'horizontal', align: 'center', justify: 'between', fill: true },
    icon('coffee_maker'),
    icon('lightbulb', undefined, 32, lamp.field('isOn')),
    paint(icon('favorite', undefined, 32, true), 'accent'),
    disc(icon('lightbulb'), lamp.field('isOn')),
  ),
})
```

`disc` puts a round chip behind it, lit while its second argument is true. `icon(weatherCondition(field))` draws the weather. To add your own icons, see [Your own icons and images](./own-icons-and-images.md).

## Pictures

`image` takes a picture field, what to show without one, a description and a ratio.

```ts example="picture" sizes="4x2"
import { clip, frame, icon, image, input, label, modify, stack, text, widget } from 'haku-sdk/widgets'

const player = input('player', 'media.playback.v1')

export default widget('demo.cover', '1.0.0', 'Cover', [player], {
  '4x2': stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 14, fill: true },
    modify(image(player.field('artwork'), icon('album', undefined, 40), 'Cover', 1), frame({ width: 112, height: 112 }), clip('concentric')),
    stack({ axis: 'vertical', align: 'start', gap: 2 },
      text(player.field('title'), 'name', { lines: 2 }), label(player.field('artist'))),
  ),
})
```

Haku fetches the picture and sizes it for the display. A module reports it as an address: see [Pictures and photos](../modules/pictures.md).

A picture in a stack that is only as wide as its content needs a `frame` with a width.

For a logo or other picture that ships with your extension, see [Your own icons and images](./own-icons-and-images.md).
