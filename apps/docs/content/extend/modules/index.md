---
title: How a module works
description: The handlers Haku calls, what a module can use, and its limits.
---

A module connects a service to Haku. It is one TypeScript file, with whatever it imports, that exports handlers for Haku to call. It keeps no server running and draws nothing.

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

type Disk = { id: string; name: string; used: number }

export const { catalog, refresh } = defineRuntimeModule<{ address: string }>({
  async catalog(ctx) {
    const disks = await (await ctx.fetch(`${ctx.settings.address}/disks`)).json<Disk[]>()
    return disks.map(({ id, name }) => ({ key: id, label: name, icon: 'hard_drive', capabilities: ['sensor.number.v1'] }))
  },
  async refresh(ctx, keys) {
    const disks = await (await ctx.fetch(`${ctx.settings.address}/disks`)).json<Disk[]>()
    return keys.map(key => {
      const disk = disks.find(({ id }) => id === key)
      return { key, capability: 'sensor.number.v1', value: disk ? { value: disk.used, unit: '%', digits: 0 } : null }
    })
  },
})
```

- `catalog` lists the **resources** the Owner can pick for a widget. Haku calls it when the connection starts.
- `refresh` reports their values, up to 20 at a time. Haku calls it every `refreshSeconds`: 30 by default, from 15 seconds to a day. Report `null` for a resource that is unavailable.

A resource names its [capabilities](../reference/capabilities.md), and each report must match one. Keep a resource's `key` the same between runs, because widgets are bound to it. The [reference](../reference/modules.md) has the other fields, such as `order` for pickers and `partOf` for a part of a device.

### The resource a new widget starts with

A widget added in Studio takes its resource by itself when only one matches. When several do, mark the one most people want with `default: true`:

```ts
return [
  { key: 'all', label: 'All services', capabilities: ['acme.status.overview.v1'], default: true },
  ...groups.map(({ id, name }) => ({ key: id, label: name, capabilities: ['acme.status.overview.v1'] })),
]
```

It works for capabilities your extension defines, not for standard ones such as `sensor.number.v1`. Mark one resource for each capability. With two defaults, such as two connections to the same service, Studio leaves the choice open. Widgets already on a page keep their resource.

## Handlers

Export only the ones you need. Most need a line in `runtime` too.

| Handler | Runs when | Needs |
| --- | --- | --- |
| `invoke` | Someone uses a [control](live.md#actions) | `actions: true` |
| `message` | Something arrives on a [connection](live.md#sockets) | |
| `follow` | The resources in use [change](live.md#only-what-is-in-use) | `live: 'used'` |
| `history` | A [chart](history-and-calendars.md) asks for the past | `history` |
| `calendar` | A [calendar widget](history-and-calendars.md#calendars) shows other dates | `calendar: true` |
| `options` | The Owner searches in a [setting](settings.md#a-list-to-search) | |
| `check` | The Owner pastes a [private link](sign-in.md#private-links) | |
| `identify` | The Owner tests an [address](requests.md#the-test-button) | |
| `browse`, `search`, `resolve` | Someone picks or shows [photos](pictures.md#photos) | `photos` |

## What `ctx` has

| | |
| --- | --- |
| `ctx.fetch` | [Requests](requests.md) to the hosts and devices you declared |
| `ctx.settings` | What the Owner [entered](settings.md) |
| `ctx.secret(key)` | A [secret](requests.md#secrets), to put in a request |
| `ctx.household` | The home's location and time zone, or null. Needs `location`. |
| `ctx.store` | JSON values that survive a restart |
| `ctx.connections`, `ctx.exchange` | [WebSocket, MQTT, TCP and UDP](live.md#sockets) |
| `ctx.resources` | [Changes to the list](live.md#changing-the-list) between calls of `catalog` |
| `ctx.events` | [Events](live.md#events) displays can react to |
| `ctx.readCalendar` | Events from an [iCalendar file](history-and-calendars.md#calendar-files) |
| `ctx.readTasks` | A [task list](history-and-calendars.md#task-lists) on a calendar server |
| `ctx.time` | `date(at)` and `midnight(date)` in the household's time zone |
| `ctx.log` | A line in the log on the connection's page |

Variables outside the handlers last until the module stops, so use `ctx.store` for a session token or a cursor. Haku encrypts what is there, and deletes it with the connection.

## Errors

Throw when the service is down or answers nonsense. Haku logs the message, keeps the last values until they go stale, and tries again. After five failed refreshes in a row the connection shows as offline. Its page then shows your message under “Couldn’t reach”, so write one sentence the Owner can act on.

A report that doesn't match its capability is left out, and the log says why.

## The sandbox

A module runs in its own process, without Node or a browser. It has JavaScript itself, `Intl`, and `fetch`, `URL`, `TextEncoder`, `crypto.subtle` (hashes and HMAC), `setTimeout` and `console`. npm packages work when they need nothing else.

- `setInterval` and `DOMParser` don't exist. Haku decides when the module runs.
- A `setTimeout` ends with the call that set it.
- `getHours` and the like use the server's clock. For the household's, use `ctx.time` or `Intl`.
- Comparing text with `localeCompare` is slow. Sort long lists with `<`.

## Limits

| | |
| --- | --- |
| Time for one call | 15 seconds, waiting included |
| CPU for one call | 250 ms. 2 s for `catalog`, `follow`, `history`, `browse` and `search`, and 5 s for `resolve`. |
| Answer of a handler | 256 KiB |
| Memory | 48 MB |
| Requests | 600 a minute, in bursts of up to 300. 4 run at once, and the rest wait. |
| One request | 10 seconds and 2 MiB |
| Resources | 10,000 |
| Storage | 1 MiB, or up to 16 MiB with `storageBytes` |
| Log | The last 50 lines, 500 characters each |
| The built module | 1 MiB |
