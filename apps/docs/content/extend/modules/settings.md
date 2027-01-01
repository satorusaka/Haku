---
title: Connection settings
description: What the Owner enters when they connect your extension.
---

`settings` in `haku.config.ts` lists up to 24 fields. Studio builds the form, checks what is typed, and stores it encrypted. The module reads them in `ctx.settings`.

```ts
settings: [
  { key: 'address', label: 'Server address', type: 'address', placeholder: 'https://nas.local' },
  { key: 'token', label: 'Access token', secret: true, help: 'Under Settings › Security on your server.' },
  { key: 'units', label: 'Units', type: 'choice', options: [{ value: 'c', label: 'Celsius' }, { value: 'f', label: 'Fahrenheit' }], default: 'c' },
  { key: 'days', label: 'Days ahead', type: 'number', min: 1, max: 14, step: 1, default: 7 },
  { key: 'archived', label: 'Show archived', type: 'toggle' },
],
```

| `type` | The module gets | Options |
| --- | --- | --- |
| `text`, the default | Text | `secret`, `maxLength` |
| `choice` | The option's `value` | `options`, `default` |
| `number` | A number | `min`, `max`, `step`, `unit`, `default` |
| `toggle` | `true` or `false` | `default` |
| `address` | Text | `placeholder` |
| `choices` | A list of `{ value, label, detail, code }` | `maxItems`, `placeholder`, `sorted` |
| `location` | `{ latitude, longitude }` or null | `allowNone`, `default` |
| `addresses` | A list of `{ id, label, host }` | `maxItems`, `addresses`. See [Private links](sign-in.md#private-links). |

Secrets are the exception: the module reads those with [`ctx.secret`](requests.md#secrets).

A setting is required unless it has `required: false`. The form for a new connection asks only for the required ones, so anything the module can't start without must be required.

`section` puts fields with the same name in one card, and `visibleWhen: { key: 'mode', equals: 'chosen' }` shows a field only when another has that value.

## A list to search

A `choices` setting lets the Owner search your service and pick several, such as bus stops. Answer the search with `options`:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeSettingChoice } from 'haku-sdk/runtime'

type Stop = { code: string; name: string; road: string }

export const { catalog, refresh, options } = defineRuntimeModule<{ stops: RuntimeSettingChoice[] }>({
  async options(ctx, key, { query }) {
    const response = await ctx.fetch(`https://api.example.com/stops?search=${encodeURIComponent(query)}`)
    const stops = await response.json<Stop[]>()
    return stops.slice(0, 50).map(({ code, name, road }) => ({ value: code, label: name, detail: `${road} · ${code}` }))
  },
  catalog: ctx => ctx.settings.stops.map(({ value, label }) => ({ key: value, label, capabilities: ['sensor.number.v1'] })),
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: 'sensor.number.v1', value: null })),
})
```

`query` is empty when the list opens. Return up to 50 results; `group` puts a heading over a run of them, and `meta` is short text at the end of a row.

When you can't search yet, throw an `Error`. The Owner reads its message under the search box, so say what to type, such as `Add the day it leaves, such as 8 Jan.`

Studio shows the value before the label. Give `code`, up to 12 characters, to show that instead, such as `SQ322` for the value `2027-01-08 SQ322`.

The Owner drags the list into order. With `sorted: true`, Studio keeps it in the order of the values instead, so start them with a date, such as `2027-01-08`, to list what comes first at the top. Give your resources an `order` to list them the same way when a widget asks for one.

Haku saves the value, label, detail and code, so the module has them without asking again.

## A place

A `location` setting lets the Owner choose the household's location, another place, or none. It also needs `location` in `runtime`, which sets how exact it is.

## When settings change

Haku calls `catalog` again, or restarts the module. A resource that keeps its `key` stays on its widgets.
