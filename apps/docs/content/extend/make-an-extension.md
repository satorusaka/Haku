---
title: Make an extension
description: Build, test and release a widget with its own data, from an empty folder.
---

You need Node 22.18 or newer (24.0 or newer on the 24 line), and Google Chrome or Chromium for the last check.

This page builds a widget that shows the fine dust in the air around the home. `haku init` starts you with the same files, which are also in [examples/air-quality](../../../../examples/air-quality).

## 1. Start the project

```sh
npx haku-sdk init haku-air-quality
cd haku-air-quality
npm install
```

`init` asks for a name and the GitHub repository people will install the extension from. It writes a small extension that already works, which you change into your own.

Node runs TypeScript files as they are, so imports name the `.ts` file. `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "ESNext.Disposable"],
    "module": "NodeNext",
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "strict": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["haku.config.ts", "test"]
}
```

A module runs in Haku's sandbox, without Node's or a browser's globals. A second file makes using one, such as `setInterval`, an error in your editor. `src/tsconfig.json`:

```json
{
  "extends": "../tsconfig.json",
  "compilerOptions": {
    "lib": ["ES2023"],
    "types": ["haku-sdk/sandbox"]
  },
  "include": ["."]
}
```

## 2. Write a widget

`src/widget.ts`:

```ts
import { caption, input, preview, stack, value, widget } from 'haku-sdk/widgets'

const level = input('level', 'sensor.number.v1')

const base = widget('demo.air-quality.level', '1.0.0', 'Air quality', [level], {
  '2x2': stack({ axis: 'vertical', align: 'start', gap: 2 },
    caption('Air quality'),
    value(level.field('value'), { scale: 'l', unit: level.field('unit'), unitStyle: 'compact', digits: 0, fallback: '—' }),
  ),
})

// Made-up data, for the catalog and `haku preview`.
export default preview(base, { reports: { level: { value: 12, unit: 'µg/m³', digits: 0 } } })
```

`input` asks for a resource with a capability, here any number. `preview` holds made-up data, which the catalog and the loading skeleton draw. The [contract](../../../../docs/sdk/widgets/README.md) lists everything a layout can hold, and [examples/widgets](../../../../examples/widgets/README.md) has widgets to borrow from.

## 3. Write the module

`src/module.ts`:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

const levels = { pm2_5: 'PM2.5', pm10: 'PM10' }
type Answer = { current: Record<keyof typeof levels, number | null> }

export const { catalog, refresh } = defineRuntimeModule({
  // What the Owner can pick when they place the widget.
  catalog: () => Object.entries(levels).map(([key, label]) => ({ key, label, icon: 'air', capabilities: ['sensor.number.v1'] })),

  // The latest value of each one a display shows.
  async refresh(ctx, keys) {
    if (!ctx.household) throw new Error('Air quality needs the household location.')
    const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
    url.search = new URLSearchParams({
      latitude: String(ctx.household.latitude), longitude: String(ctx.household.longitude), current: Object.keys(levels).join(','),
    }).toString()
    const response = await ctx.fetch(url)
    if (!response.ok) throw new Error(`The air quality service answered ${response.status}.`)
    const { current } = await response.json<Answer>()
    return keys.map(key => {
      const value = current[key as keyof typeof levels] ?? null
      return { key, capability: 'sensor.number.v1', value: value === null ? null : { value, unit: 'µg/m³', digits: 0 } }
    })
  },
})
```

`catalog` lists what the Owner can pick for a widget. `refresh` reads the values of the ones in use. Haku blocks requests to hosts the extension doesn't declare. [Runtime modules](../../../../docs/sdk/runtime-modules.md) covers secrets, devices on the home network, sockets, storage, actions and history.

An extension with widgets only leaves this file and `runtime` out.

## 4. Describe the extension

`haku.config.ts`:

```ts
import { defineExtension } from 'haku-sdk/extension'
import widget from './src/widget.ts'

export default defineExtension({
  id: 'demo.air-quality',
  title: 'Air quality',
  description: 'Fine dust in the air around your home.',
  icon: 'air',
  repository: 'demo/haku-air-quality',
  version: '1.0.0',
  haku: '0.2.0',
  widgets: [widget],
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 900,
    network: [{ host: 'air-quality-api.open-meteo.com', purpose: 'Air quality' }],
    // Coarse is rounded to about a kilometre. The Owner sees this before they install the extension.
    location: { precision: 'coarse', purpose: 'The air around your home' },
  },
})
```

`id` starts with a name of your own, and every widget key and capability name starts with it. `haku` is the oldest Haku the extension works on: see [Which Haku an extension works on](../../../../docs/sdk/extensions.md#which-haku-an-extension-works-on). Values the Owner has to enter go in `settings`. For an API key, add `apiKey` too: see [Signing in with an API key](../../../../docs/sdk/runtime-modules.md#signing-in-with-an-api-key). `defineCapability` adds a report shape Haku doesn't have; list it in `capabilities`.

## 5. Look at it, and try it

```sh
npx haku preview                                             # every widget in a browser, following your edits
npx haku dev --household 1.29,103.85,Asia/Singapore          # the module against the real service
```

`haku dev` prints what the module lists and reports, marks what Haku would refuse, and shows the requests it blocked. Put settings in a JSON file and pass `--settings settings.json`. Keep that file out of git.

## 6. Test the module

`test/module.test.ts`:

```ts
import assert from 'node:assert/strict'
import test from 'node:test'
import { startModule } from 'haku-sdk/testing'

const household = { latitude: 1.29027, longitude: 103.85196, timeZone: 'Asia/Singapore' }

test('reads the levels at the rounded location', async t => {
  const module = await startModule({ household, respond: () => Response.json({ current: { pm2_5: 12.4, pm10: null } }) })
  t.after(() => module.stop())
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['PM2.5', 'PM10'])
  assert.deepEqual(await module.refresh(), [
    { key: 'pm2_5', capability: 'sensor.number.v1', value: { value: 12.4, unit: 'µg/m³', digits: 0 } },
    { key: 'pm10', capability: 'sensor.number.v1', value: null },
  ])
  assert.equal(module.requests[0]!.url.searchParams.get('latitude'), '1.29')
})

test('says so when the service is down', async t => {
  const module = await startModule({ household, respond: () => new Response('', { status: 503 }) })
  t.after(() => module.stop())
  await module.catalog()
  await assert.rejects(module.refresh(), /answered 503/)
})
```

`startModule` runs the module in the sandbox Haku uses, with the same request checks and limits.

```sh
npx tsc && npx tsc -p src && node --test
```

| Option | For |
| --- | --- |
| `settings` | What the Owner entered, secrets included. Use made-up ones. |
| `household` | The home's location. |
| `respond` | Answers each request with a `Response`. Throw to act out a service that can't be reached. |
| `now`, `module.advance(ms)` | The time. It stands still until you move it. |
| `store` | Pass an earlier module's `store` to test a restart. |
| `signedIn` | The access token of a signed-in Owner. |
| `route` | Where sockets go: a server your test runs. |

`module` has `catalog`, `refresh`, `deliver` (what arrived on its connections), `invoke`, `search` and `history`. They throw a `ModuleError` when Haku would refuse the answer. Its `keyRejected` is the reason a module gave with `ctx.keyRejected`. `requests`, `refused`, `logs`, `events` and `calls` show what happened.

## 7. Try it on your own Haku

```sh
npx haku pack
```

`pack` builds the extension into one file, such as `air-quality-1.0.0.haku`. In Studio, open **Extensions › Sources**, turn on **Developer mode** and choose the file. You can upload a new build without raising the version.

To update your displays on every save instead:

```sh
npx haku dev --server https://haku.local
```

Use the address you open Studio at. The first time, enter the code it shows in Studio under **Extensions › Sources › Connect computer**, then install the build. Studio asks again only when a build needs more access. The module's log and errors appear in your terminal. Ctrl+C stops, and the last build stays.

Your computer's access is for this extension only, and ends after 30 days without use.

A test build replaces the published version. To return to it, choose **Go back** on the extension's page.

## 8. Release it

```sh
npx haku build
npx haku verify
```

`build` writes `haku-extension.json` and `release/`. Commit both. `verify` checks that they match your source, that Haku accepts them, that the module starts in the sandbox, and that every widget fits at every size a display can give it. Run it in CI too.

Then push, and publish a GitHub release tagged `v1.0.0`, the `version` in `haku.config.ts`. People read the release's text in Studio before they update, so say what changed. In Studio, add the repository under **Extensions**. For the next release, raise `version`, and also the version of each widget you changed.
