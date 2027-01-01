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
| `text`, the default | Text | `secret`, `maxLength`, `multiline`, `placeholder` |
| `choice` | The option's `value` | `options`, `default`. See [Several, or one of many](#several-or-one-of-many). |
| `number` | A number | `min`, `max`, `step`, `unit`, `slider`, `default` |
| `toggle` | `true` or `false` | `default` |
| `date` | `2027-02-12` | `min`, `max` |
| `dateRange` | `{ start, end }`, the last day included | `min`, `max` |
| `time` | `07:30` | `default` |
| `timeRange` | `{ start, end }`. An `end` before `start` is the next morning. | `default` |
| `duration` | Minutes | `min`, `max`, `step`, `default` |
| `color` | `#0e9f6e` | `default` |
| `address` | Text | `placeholder` |
| `choices` | A list of `{ value, label, detail, code }` | `maxItems`, `placeholder`, `sorted`, `item`, `fields` or `forms`, `find`. See [A list to search](#a-list-to-search). |
| `list` | A list of `{ id }` and your fields | `maxItems`, `item`, `fields`. See [A list to fill in](#a-list-to-fill-in). |
| `location` | `{ latitude, longitude }` or null | `allowNone`, `default` |
| `addresses` | A list of `{ id, label, host }` | `maxItems`, `addresses`. See [Private links](sign-in.md#private-links). |

A limit on a date is `'today'`, a number of days from today such as `{ days: 360 }`, or a date. A slider needs `min` and `max`. `unit` shows after the number as you wrote it, so a short one such as `min` or `wk` reads well after 1 too.

An optional setting the Owner leaves empty is null.

Secrets are the exception: the module reads those with [`ctx.secret`](requests.md#secrets).

A setting is required unless it has `required: false`. The form for a new connection asks only for the required ones that show, so anything the module can't start without must be required.

`section` puts fields with the same name in one card, and `visibleWhen: { key: 'mode', equals: 'chosen' }` shows a field only when another has that value. A hidden one isn't asked for, even when it is required.

## Several, or one of many

A `choice` with `multiple: true` lets the Owner pick several of its `options`, such as weekdays. The module gets a list of their values.

With `search: true` it has no `options`: the Owner searches for one thing, and you answer as for [a list](#a-list-to-search). The module gets its `{ value, label, detail, code }`, or null. It needs `required: false`, because there is nothing to search before the integration is connected.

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

### Ask for more than one thing

When one search box isn't enough, such as for a flight number and a date, give the setting `fields` and name one `item`. Studio then shows an **Add a flight** button, which opens a small form with the matches under it.

```ts
{
  key: 'flights', label: 'Flights', type: 'choices', maxItems: 50, sorted: true, required: false, item: 'flight',
  fields: [
    { key: 'number', label: 'Flight number', placeholder: 'SQ322', maxLength: 8 },
    { key: 'date', label: 'Leaves on', type: 'date', min: 'today', max: { days: 360 } },
  ],
}
```

`options` gets what the Owner filled in as `fields`, once all of it is valid, and `query` is empty. Throw `ctx.fieldError` to show a message at one field:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeSettingChoice } from 'haku-sdk/runtime'

type Flight = { id: string; from: string; to: string; leaves: string }

export const { catalog, refresh, options } = defineRuntimeModule<{ flights: RuntimeSettingChoice[] }>({
  async options(ctx, key, { fields }) {
    const response = await ctx.fetch(`https://api.example.com/flights/${fields.number}?date=${fields.date}`)
    if (response.status === 404) throw ctx.fieldError('number', 'No flight has this number.')
    const flights = await response.json<Flight[]>()
    return flights.map(({ id, from, to, leaves }) => ({ value: `${fields.date} ${id}`, code: String(fields.number), label: `${from} to ${to}`, detail: leaves }))
  },
  catalog: ctx => ctx.settings.flights.map(({ value, label }) => ({ key: value, label, capabilities: ['sensor.number.v1'] })),
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: 'sensor.number.v1', value: null })),
})
```

A form has up to six fields of any type but `address`, `addresses`, `location`, `choices` and `list`, and none can be `secret`. They can use `visibleWhen` on each other.

Add `find: 'auto'` to look things up as soon as the form is filled in, without a **Find** button. A date then shows its calendar in the form, and the matches take its place. Studio waits until a typed field is left, and keeps an answer while its page is open, which helps when each lookup costs something.

### Search inside a form

A `choice` field with `search: true` finds its value in your service, such as an airport. `options` is then called with that field's key as `field` and the text as `query`. Answer as for a list. When the form itself is looked up, `fields` holds the whole match the Owner picked: `{ value, label, detail, code }`.

### More than one way to find it

Give `forms` instead of `fields` to offer several, as tabs. `options` gets the key of the one in use as `form`. `swap` puts a button between two fields that changes them over.

```ts
{
  key: 'flights', label: 'Flights', type: 'choices', maxItems: 50, required: false, item: 'flight', find: 'auto',
  forms: [
    { key: 'number', label: 'Flight number', fields: [
      { key: 'number', label: 'Flight number', placeholder: 'SQ322', maxLength: 8 },
      { key: 'date', label: 'Leaves on', type: 'date', min: 'today' },
    ] },
    { key: 'route', label: 'Route', swap: ['from', 'to'], fields: [
      { key: 'from', label: 'From', type: 'choice', search: true, placeholder: 'City or airport' },
      { key: 'to', label: 'To', type: 'choice', search: true, placeholder: 'City or airport' },
      { key: 'date', label: 'Leaves on', type: 'date', min: 'today' },
    ] },
  ],
}
```

### Say more than a list of matches

A match with a `start` and an `end` is drawn as a journey, with `note` under its code and `length` between the two. `next` offers to add another afterwards, with a form filled in:

```ts
{
  value: '2027-02-12 TR880', code: 'TR880', note: 'Scoot', label: 'Singapore to Osaka', detail: 'Fri 12 Feb · 03:05',
  start: { text: '03:05', note: 'SIN' }, end: { text: '10:15', note: 'KIX' }, length: '6h 10m',
  next: { label: 'Add the way back', detail: 'Osaka to Singapore', form: 'route', fields: { from: osaka, to: singapore } },
}
```

When nothing matches, answer with an object to say why and what would work. Each of up to four `try` is a button that changes those fields and looks again:

```ts
return { options: [], message: 'TR805 doesn’t leave on Thu 11 Feb.', try: [{ date: '2027-02-12' }, { date: '2027-02-13' }] }
```

## A list to fill in

A `list` holds things the Owner describes themselves, with the same `item` and `fields`. The list itself isn't searched, but a field can be.

```ts
{
  key: 'bins', label: 'Bins', type: 'list', maxItems: 12, required: false, item: 'bin',
  fields: [
    { key: 'name', label: 'Name' },
    { key: 'next', label: 'Next collection', type: 'date' },
    { key: 'color', label: 'Colour', type: 'color', required: false },
  ],
}
```

The module gets `[{ id: '5f0c2a9b1e47', name: 'Recycling', next: '2027-01-08', color: null }]`, in the Owner's order. An `id` stays the same when the Owner edits the item, so use it in the resource's key. Studio names a row after its first field and shows a colour as a dot.

## A place

A `location` setting lets the Owner choose the household's location, another place, or none. It also needs `location` in `runtime`, which sets how exact it is.

## When settings change

Haku calls `catalog` again, or restarts the module. A resource that keeps its `key` stays on its widgets.
