---
title: Preview data and states
description: What a widget shows in the catalog, while it loads and when a device is offline.
---

## Preview data

Give each widget made-up data. The catalog, `haku preview` and the loading skeleton draw it.

```ts
export default preview(base, {
  at: '2026-12-12T10:09:30', zone: 'Asia/Singapore',
  settings: { name: 'Bedroom' },
  reports: { sensor: { value: 21.5, unit: '°C', digits: 1 } },
})
```

`reports` has one entry for each input, by its name, in the capability's shape. `at` stops the clock. `footprints` gives a size its own data. Without a preview, Haku makes something up, and `haku check` tells you.

Never put real data from a home here. It is published with the extension.

## Loading

Until the first value arrives, Haku draws the widget's own layout with bars in place of the values. `unredacted(node)` keeps a part as it is, such as a logo. To draw your own, read `status('loading')`.

## Offline

When a required input is out of date or can't be reached, Haku fades the tile. To say more, read `status`:

| `status(…)` | Is |
| --- | --- |
| `'stale'`, `'unavailable'` | True or false |
| `'asOf'` | When the value is from |
| `'message'` | Why the last tap failed, such as "No reply" |

```ts
when(text(status('message'), 'label'), { field: status('message'), present: true })
```

`status('stale', 'sensor')` asks about one input.
