---
title: Actions and live data
description: Controls, sockets, values that arrive on their own, and events.
---

## Actions

Set `actions: true` and export `invoke`. It runs when someone uses a control that sends one of your resource's actions.

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

const server = 'https://api.example.com'

export const { catalog, refresh, invoke } = defineRuntimeModule({
  catalog: () => [{ key: 'pump', label: 'Garden pump', icon: 'water_pump', capabilities: ['control.power.v1'] }],
  async refresh(ctx, keys) {
    const { on } = await (await ctx.fetch(`${server}/pump`)).json<{ on: boolean }>()
    return keys.map(key => ({ key, capability: 'control.power.v1', value: { isOn: on } }))
  },
  async invoke(ctx, { action, args }) {
    if (action !== 'setPower') return 'declined'
    const response = await ctx.fetch(`${server}/pump`, { method: 'POST', body: JSON.stringify({ on: args.isOn }) })
    return response.ok ? 'accepted' : 'declined'
  },
})
```

Haku checks the arguments before it calls. `declined` shows the control as failed.

The new state shows with the next report, so keep `refreshSeconds` short, or use a socket. The Owner can turn control off for each connection.

## Sockets

Haku holds the socket and connects again when it drops. The module opens it by name, and `message` gets what arrives:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

type Reading = { id: string; watts: number }
const latest = new Map<string, number>()
const report = (key: string) => ({ key, capability: 'sensor.number.v1', value: { value: latest.get(key) ?? 0, unit: 'W', digits: 0 } })

export const { catalog, refresh, message } = defineRuntimeModule<{ address: string }>({
  async catalog(ctx) {
    await ctx.connections.open('meter', `ws://${ctx.settings.address}/live`)
    return [{ key: 'solar', label: 'Solar', capabilities: ['sensor.number.v1'] }, { key: 'home', label: 'Home', capabilities: ['sensor.number.v1'] }]
  },
  async message(ctx, events) {
    const changed = new Set<string>()
    for (const event of events) {
      if (event.type === 'open') await ctx.connections.send('meter', JSON.stringify({ subscribe: 'power' }))
      if (event.type === 'closed' || event.type === 'dropped') latest.clear()
      if (event.type !== 'message') continue
      const { id, watts } = JSON.parse(String(event.data)) as Reading
      latest.set(id, watts)
      changed.add(id)
    }
    return [...changed].map(report)
  },
  refresh(ctx, keys) {
    if (!keys.every(key => latest.has(key))) throw new Error('Waiting for the first readings.')
    return keys.map(report)
  },
})
```

Sockets go to a [device](requests.md#devices-at-home) whose `protocols` include theirs, up to 4 at once.

| Event | Means |
| --- | --- |
| `open` | Connected, or connected again. Sign in and subscribe here. |
| `message` | `data`, and `topic` for MQTT |
| `closed` | Lost, with a `reason`. Haku is connecting again. |
| `dropped` | The module fell behind, and Haku threw messages away. Ask the service again. |
| `skipped` | A message was too large to hand over |

A message over 256 KiB closes the connection. Open it with `skipLarge: true` to leave out such messages instead.

### Requests over a WebSocket

`ctx.connections.request(name, message)` sends JSON with an `id` and waits for the message that repeats it. For a long list, read it in pages:

```ts
await ctx.connections.open('hub', url, { answerBytes: 32 * 1024 * 1024 })
const got = await ctx.connections.request('hub', { type: 'get_items' }, { list: 'result', fields: ['id', 'name'] })
for await (const page of got.pages()) add(page)
```

### MQTT

Declare the topics, with `+` and `#` as in MQTT, and subscribe as you open:

```ts
local: [{ setting: 'broker', protocols: ['mqtt', 'mqtts'], topics: ['solar/#'], purpose: 'Reads your inverter' }],
```

```ts
await ctx.connections.open('broker', `mqtt://${ctx.settings.broker}`, { subscribe: ['solar/#'], username: 'haku', password: ctx.secret('password') })
await ctx.connections.publish('broker', 'solar/limit', '80')
```

### TCP and UDP

`ctx.exchange` sends once and returns what comes back, up to the `until` text or the device closing:

```ts
const { data } = await ctx.exchange(`tcp://${host}:3493`, 'LIST VAR ups\n', { until: 'END LIST VAR ups\n' })
```

## Values that arrive on their own

With `live: true`, Haku stops calling `refresh` on a timer. Values stay fresh while the connections are up, and go stale as soon as one drops. When it is back, `message` gets `open`, and then `refresh` runs for every resource. Throw there until the service has answered, and Haku tries again.

`message` gets what arrives as soon as `catalog` has returned, also while a `refresh` runs. So the first `refresh` can wait up to 15 seconds for the service to say its values.

Give a resource `timed: true` when the service doesn't push it. Haku then reads it every `refreshSeconds`.

### Only what is in use

A service may have thousands of resources and a display a few. With `live: 'used'`, `follow` gets the keys in use each time they change. They are all of them, not only the new ones:

```ts
async follow(ctx, keys) {
  await ctx.connections.send('hub', JSON.stringify({ subscribe: keys }))
},
```

## Changing the list

`ctx.resources` changes what `catalog` returned:

| | |
| --- | --- |
| `upsert(resources)` | Adds or changes these, and leaves the rest. Inside `catalog`, it adds a page of a long list. |
| `retire(keys)` | Removes these |
| `reload()` | Has Haku call `catalog` again and then read everything, when a lot changed. At most every 10 seconds, but at once in `invoke` |

## Events

An event tells displays that something happened. The household chooses how each display reacts: show a [cover](../widgets/full-page.md#covers), turn to a page with the resource, or nothing.

```ts
events: [{ kind: 'media.playing', suggests: 'cover' }],
```

```ts
const id = await ctx.events.raise('media.playing', { key: 'kitchen' })
await ctx.events.resolve(id)
```

| Kind | For a resource with |
| --- | --- |
| `media.playing` | `media.playback.v1` |
| `calendar.starting` | `calendar.events.v1` |
| `safety.smoke` | `sensor.state.v1`. Reaches every display in the home. |

`ends` says how an event finishes: `resolve` by default, `timeout` with `timeoutMs`, or `action` when a person closes it. A module can raise 10 a minute and have 4 at once.
