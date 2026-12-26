---
title: Widget settings
description: What people can change about a widget in Studio.
---

Pass settings after the layouts, and read one with `setting(settings, 'name')`. Studio draws the form.

```ts example="settings" sizes="2x2"
import { choiceSetting, colorSetting, icon, iconSetting, input, paint, setting, stack, text, textSetting, toggleSetting, value, when, widget } from 'haku-sdk/widgets'

const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  name: textSetting('Name', 'Freezer'),
  icon: iconSetting('Icon', 'kitchen'),
  color: colorSetting('Colour', 'blue'),
  digits: choiceSetting('Decimals', 1, [{ value: 0, label: 'None' }, { value: 1, label: 'One' }]),
  showName: toggleSetting('Show name', true),
}

export default widget('demo.reading', '1.0.0', 'Reading', [sensor], {
  '2x2': stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
    paint(icon(setting(settings, 'icon'), undefined, 28), 'accent'),
    stack({ axis: 'vertical', align: 'start', gap: 2 },
      when(text(setting(settings, 'name'), 'name', { lines: 1 }), { field: setting(settings, 'showName'), equals: true }),
      value(sensor.field('value'), { scale: 'l', unit: sensor.field('unit'), unitStyle: 'compact', digits: setting(settings, 'digits') }))),
}, settings)
```

| Setting | Gives |
| --- | --- |
| `textSetting(label, initial)` | Text. `{ multiline, maxLength }` for a note |
| `numberSetting(label, initial, min, max, step)` | A number |
| `toggleSetting(label, initial)` | On or off |
| `choiceSetting(label, initial, options)` | One of a few |
| `iconSetting(label, initial)` | Any Material Symbol |
| `colorSetting(label, initial)` | The colour of everything painted `accent`. No layout has to read it |
| `backgroundSetting()` | Whether the tile has a background |
| `hourCycleSetting()` | A 12 or 24-hour clock for this widget |
| `photosSetting()` | Photos from a connected library |
| `listSetting(label, options, { max })` | Which options show, and their order |
| `optionIconsSetting(label, options)` | An icon for each option of a list |

A chart takes a number setting for a goal or a limit, and a choice setting for its period.

## Settings your extension needs

A report holds up to 64 KB, so a widget that filters or sorts a long list needs its extension to do it. Name those settings on the input:

```ts
const settings = {
  sort: choiceSetting('Sort by', 'title', [{ value: 'title', label: 'Title' }, { value: 'added', label: 'Newest' }]),
  unread: toggleSetting('Unread only', false),
}
const books = input('books', 'demo.books.v1', { settings: ['sort', 'unread'] })
```

The module's [`report`](../modules/capabilities.md#a-report-for-one-widget) then answers for this widget. Buttons still act on the resource the widget is bound to.

An input can pass up to 16 text, number, toggle, choice and list settings, 4,096 characters in all. It must read one resource, and not history or a calendar. Complications can't pass any.

## Photos

Haku plays the photos the Owner picks. A widget draws the current one, and can show where and when it was taken.

```ts example="photos" sizes="4x3"
import { artwork, photo, photosSetting, stack, text, when, widget } from 'haku-sdk/widgets'

const caption = [{ field: photo('place'), present: true }]

export default widget('demo.photos', '1.0.0', 'Photos', [], {
  '2x2..8x6': artwork(
    stack({ axis: 'vertical', justify: 'end', fill: true }, when(text(photo('place'), 'name', { lines: 1 }), ...caption)),
    { image: photo('image'), fill: 'image', scrim: caption, tap: 'next' }),
}, { photos: photosSetting() })
```

## Presets

A preset lists the widget in Studio a second time, set up for one use. `suggest` puts the matching resources first.

```ts
export default presets(sensor, [{
  key: 'humidity', title: 'Humidity',
  settings: { name: 'Humidity', icon: 'humidity_percentage' },
  suggest: { deviceClass: ['humidity'], words: ['humidity'] },
}])
```
