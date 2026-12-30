---
title: Buttons and controls
description: Switches, sliders, steppers, choices and the More drawer.
---

A control sends one of its input's **actions**. Haku draws the pressed, waiting and failed states, keeps targets big enough for a finger, and handles the keyboard.

## Buttons

```ts example="buttons" sizes="4x2"
import { button, input, stack, widget } from 'haku-sdk/widgets'

const server = input('server', 'demo.server.v1')

export default widget('demo.server', '1.0.0', 'Server', [server], {
  '4x2': stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12 },
      button(undefined, server.action('start'), { label: 'Start', shape: 'round', look: 'accent', icon: 'play_arrow', filled: true }),
      button(undefined, server.action('pause'), { label: 'Pause', shape: 'round', icon: 'pause', filled: true }),
      button(undefined, server.action('stop'), { label: 'Stop', shape: 'round', look: 'danger', icon: 'stop', filled: true, confirm: true }),
    ),
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12 },
      button(undefined, server.action('restart'), { label: 'Restart', shape: 'pill', icon: 'restart_alt' }),
      button(undefined, server.action('logs'), { label: 'Clear logs', shape: 'pill', look: 'quiet' }),
    ),
  ),
})
```

| Option | Values |
| --- | --- |
| `shape` | `round`, `pill`, or `wide` to share the row's free width |
| `look` | `accent`, `regular`, `quiet` or `danger` |
| `size` | `small`, for list rows |
| `args` | What the action needs, such as `{ id: item.id }` |
| `confirm` | Acts on a second tap |
| `busy`, `disabled` | Conditions that show it working, or dim it |

For a button of your own, leave out `shape` and draw it with `style`.

## On and off

```ts example="toggle" sizes="2x1 2x2"
import { capsule, disc, icon, input, lit, stack, text, toggle, value, widget } from 'haku-sdk/widgets'

const plug = input('plug', 'control.power.v1')
const isOn = plug.field('isOn')
const power = plug.action('setPower')
const when = [{ field: isOn, equals: true }]

export default widget('demo.plug', '1.0.0', 'Plug', [plug], {
  '2x1': lit(capsule(toggle(isOn, power, {
    label: 'Coffee machine', arg: 'isOn', plain: true,
    style: state => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
      icon('coffee_maker', undefined, 24, state.value), text('Coffee', 'name')),
  })), { when }),
  '2x2': stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
    toggle(isOn, power, {
      label: 'Coffee machine', arg: 'isOn', plain: true, style: state => disc(icon('coffee_maker', undefined, 24, state.value), state.value),
    }),
    stack({ axis: 'vertical', align: 'start' },
      text('Coffee', 'name'), value(isOn, { words: { on: 'On', off: 'Off' }, level: 'secondary' })),
  ),
})
```

`arg` names the argument that carries the new value. `style` draws the control, and `plain` leaves out the button behind it. `state.value` is what the control shows right now: it moves with the finger, before the device answers.

## Sliders and steppers

```ts example="sliders" sizes="2x2 4x1"
import { icon, input, range, stack, text, value, widget } from 'haku-sdk/widgets'

const lamp = input('lamp', 'control.level.v1')

export default widget('demo.dimmer', '1.0.0', 'Dimmer', [lamp], {
  '2x2': range(lamp.field('level'), lamp.action('setLevel'), {
    label: 'Brightness', arg: 'level', min: 0, max: 100, step: 1, axis: 'vertical', drag: 'relative',
    style: state => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
      text('Lamp', 'name'), value(state.value, { scale: 'l', unit: '%', words: { zero: 'Off' } })),
  }),
  '4x1': stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true },
    icon('lightbulb', undefined, 24),
    range(lamp.field('level'), lamp.action('setLevel'), { label: 'Brightness', arg: 'level', min: 0, max: 100, step: 1, track: 'groove' })),
})
```

A slider that is a layout’s root takes the whole tile. Haku draws a ruler and a raised, lit level over it, so keep `style` to a few words and an icon. They are drawn again on the level in dark ink. With `lit`, the tile takes a deep shade of the light’s colour and the level lights. With `gradient: 'warmth'`, the tile is the colour scale and a dot in the selected colour marks the level. `track: 'groove'` draws a thin slider inside a layout instead.

```ts example="stepper" sizes="4x1 4x2"
import { bleed, choice, icon, input, modify, stack, stepper, value, widget } from 'haku-sdk/widgets'

const unit = input('unit', 'climate.control.v1')
const domain = { min: unit.field('min'), max: unit.field('max'), step: unit.field('step') }
const target = stepper(unit.field('target'), unit.action('setTarget'), {
  label: 'Temperature', arg: 'target', domain, plain: true,
  decrement: icon('remove'), increment: icon('add'),
  style: state => value(state.value, { scale: 'm', unit: '°', unitStyle: 'compact', digits: 1 }),
})

export default widget('demo.climate', '1.0.0', 'Climate', [unit], {
  '4x1': target,
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    target,
    modify(choice(unit.field('mode'), unit.action('setMode'), {
      label: 'Mode', arg: 'mode', options: unit.field('modes'), limit: 4, show: 'icon',
      icons: { heat: 'mode_heat', cool: 'mode_cool', dry: 'humidity_low', fan_only: 'mode_fan' },
      labels: { fan_only: 'Fan' }, exclude: ['off'],
    }), bleed('horizontal'), bleed('bottom'))),
})
```

`choice` shows the first `limit` options of a list. `exclude` leaves some out.

## The More drawer

Put what doesn't fit in a drawer. `more()` opens it, and so does holding the tile. You list the rows, and Haku draws them.

```ts example="drawer" sizes="2x2"
import { choiceRow, drawer, icon, input, levelRow, more, section, stack, text, toggleRow, widget } from 'haku-sdk/widgets'

const fan = input('fan', 'fan.control.v1')

export default widget('demo.fan', '1.0.0', 'Fan', [fan], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'center', justify: 'between' }, icon('mode_fan', undefined, 24), more()),
    text('Fan', 'name')),
}, {}, undefined, drawer([
  section(undefined,
    toggleRow('Power', fan.field('isOn'), fan.action('setPower'), { arg: 'isOn' }),
    levelRow('Speed', fan.field('speed'), fan.action('setSpeed'), { arg: 'speed', min: 0, max: 100, unit: '%' })),
  section('Preset',
    choiceRow('Preset', fan.field('preset'), fan.action('setPreset'), { arg: 'preset', options: fan.field('presets') })),
], 'Fan'))
```

There are also `stepperRow`, `pairRow` and `togglesRow`, up to 8 rows in 4 sections.
