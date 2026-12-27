---
title: History and calendars
description: A sensor's past for charts, events for any date, and task lists.
---

## History

A [chart](../widgets/charts.md) reads what your service recorded. Declare what you can serve, one line for each kind:

```ts
history: [
  { kind: 'sample', windows: ['6h', '24h'], resolutions: ['raw'], maxItems: 288 },
  { kind: 'delta', windows: ['localDay', 'local7d'], resolutions: ['hour', 'day'], maxItems: 168 },
],
```

| Kind | Holds | At most |
| --- | --- | --- |
| `sample` | `samples` of `{ at, value }` | 400 |
| `envelope` | `buckets` with `first`, `last`, `min`, `max` and `count` | 64 |
| `delta` | `buckets` with `delta`, `partial` and `reset` | 168 |
| `state` | `intervals` that are `open`, `closed` or `unknown` | 200 |

`6h`, `24h` and `7d` end now. `localDay`, `local7d`, `local14d` and `localMonth` follow the household's days.

Export `history`. Haku calls it only for what you declared:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

export const { catalog, refresh, history } = defineRuntimeModule({
  catalog: () => [{ key: 'cpu', label: 'Processor', capabilities: ['sensor.number.v1'] }],
  refresh: (ctx, keys) => keys.map(key => ({ key, capability: 'sensor.number.v1', value: null })),
  async history(ctx, { key, window, maxItems }) {
    const url = new URL(`https://api.example.com/history/${key}`)
    url.search = new URLSearchParams({ from: window.start, to: window.end, points: String(maxItems) }).toString()
    const points = await (await ctx.fetch(url)).json<{ time: string; value: number }[]>()
    if (!points.length) return null
    return {
      unit: '%',
      samples: points.map(({ time, value }) => ({ at: time, value })),
      coverage: [{ start: points[0]!.time, end: window.end }],
    }
  },
})
```

- Times are UTC, such as `2026-12-24T08:00:00Z`, inside `window` and earliest first.
- Ask the service for fewer, coarser points when there are too many. Haku refuses a list over `maxItems`.
- `coverage` says when the service was recording. Any other time shows as a gap, so leaving it out shows no data.
- Return null for a resource without history.

Haku keeps each answer for `refreshSeconds` and shares it between displays.

## Calendars

A resource with `calendar.events.v1` is a calendar. `refresh` reports what comes next: up to 40 events in the next 7 days, earliest first.

Widgets also show months and past days. For those, set `calendar: true` and export `calendar`:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeSettingAddress } from 'haku-sdk/runtime'

const day = 24 * 60 * 60 * 1000

export const { catalog, refresh, calendar } = defineRuntimeModule<{ calendars: RuntimeSettingAddress[] }>({
  catalog: ctx => ctx.settings.calendars.map(({ id, label }) => ({ key: id, label, capabilities: ['calendar.events.v1'] })),
  refresh: (ctx, keys) => Promise.all(keys.map(async key => {
    const start = ctx.time.date(ctx.now()), end = ctx.time.date(ctx.now() + 7 * day)
    const { ok, events } = await ctx.readCalendar(ctx.address('calendars', key), { start, end, maxItems: 40 })
    const next = events.map(({ title, start, end, allDay }) => ({ title, start, end, allDay }))
    return { key, capability: 'calendar.events.v1', value: ok ? { events: next } : null }
  })),
  calendar: (ctx, { key, start, end, zone, maxItems }) => ctx.readCalendar(ctx.address('calendars', key), { start, end, zone, maxItems }),
})
```

`start` and `end` are dates, the end not included. Return `{ events }`, or null when the calendar can't be read now.

### Calendar files

`ctx.readCalendar` reads an iCalendar (`.ics`) file of up to 10 MiB. It takes a URL, a [private link](sign-in.md#private-links) or a secret, and returns the events between two dates. A repeating event comes once for each date, with moved and cancelled ones worked out.

- An answer other than success has `ok: false` and no events. Something that isn't a calendar throws.
- An all-day event also has `startDate` and `endDate`.
- Haku keeps the file for two minutes, so asking for other dates costs no second download.

### Task lists

A calendar server can hold task lists too. With `tasks: true` in a guide's `account`, the Owner can pick them, and each comes with `tasks: true` in the setting. Report it as `tasks.list.v1`:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeSettingAddress } from 'haku-sdk/runtime'

export const { catalog, refresh, invoke } = defineRuntimeModule<{ calendars: RuntimeSettingAddress[] }>({
  catalog: ctx => ctx.settings.calendars.filter(({ tasks }) => tasks).map(({ id, label }) => ({ key: id, label, capabilities: ['tasks.list.v1'] })),
  refresh: (ctx, keys) => Promise.all(keys.map(async key => {
    const { ok, items, open } = await ctx.readTasks(ctx.address('calendars', key))
    return { key, capability: 'tasks.list.v1', value: ok ? { items, open } : null }
  })),
  async invoke(ctx, { key, args }) {
    const { ok } = await ctx.setTaskDone(ctx.address('calendars', key), String(args.item), args.done === true)
    await ctx.resources.reload()
    return ok ? 'accepted' : 'declined'
  },
})
```

- `ctx.setTaskDone` needs `actions: true` under `runtime`.
- A repeating task moves to its next date when it is done.
- Haku fetches a list again only when the server says it changed, so a short `refreshSeconds` is fine.
