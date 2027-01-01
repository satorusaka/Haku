---
title: Test a module
description: Run a module in Haku's sandbox, against a test or the real service.
---

## In a test

`startModule` runs the module in the sandbox Haku uses, with the same checks and limits. Your test plays the service:

```ts
import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'

const settings = { address: 'https://nas.local', apiKey: 'made-up' }

test('sends the key, and says when it is wrong', async t => {
  let status = 200
  const module = await startModule({ settings, respond: () => Response.json({ count: 4 }, { status }) })
  t.after(() => module.stop())

  await module.catalog()
  assert.equal(module.requests[0]!.headers['x-api-key'], 'made-up')

  status = 401
  await assert.rejects(module.refresh(), error => error instanceof ModuleError && error.keyRejected !== undefined)
})
```

| Option | For |
| --- | --- |
| `settings` | What the Owner entered, secrets included. Use made-up ones. |
| `household` | The home's location and time zone |
| `respond` | Answers each request with a `Response`. Throw to act out a service that can't be reached. |
| `now` | The time. It stands still until `module.advance(ms)`. |
| `store` | Pass an earlier module's `store` to test a restart |
| `signedIn` | The access token of a signed-in Owner |
| `route` | Where sockets go: a server your test runs |

`module` calls each handler, and throws a `ModuleError` when Haku would refuse the answer:

| | |
| --- | --- |
| `catalog()`, `refresh(keys)` | Without keys, `refresh` reads everything listed |
| `invoke({ key, capability, action, args })` | A tap on a control |
| `deliver()` | Hands over what arrived on sockets, and returns the reports |
| `follow(keys)` | The resources in use |
| `history(key, request)`, `calendar(key, start, end)` | |
| `report(key, capability, settings)` | What one widget's settings call for |
| `search(setting, query)`, `check(setting, id)` | The Owner searching, or pasting a link. For a search inside a form, add `{ form: 'route', field: 'to' }`. |
| `find(setting, fields, form)` | The Owner filling in a form, such as `{ number: 'SQ322', date: '2027-01-08' }`. Leave out `form` when there is only one. |
| `identify(setting)` | The Owner testing an address |
| `photos.browse()`, `photos.search(query)`, `photos.resolve(picks)` | |

`requests`, `refused`, `logs`, `events`, `resources` and `calls` show what happened.

## Against the real service

```sh
npx haku dev --settings settings.json --household 1.29,103.85,Asia/Singapore
```

It prints what the module lists and reports, marks what Haku would refuse, and shows blocked requests and the log. `settings.json` holds the values an Owner would enter:

```json
{ "address": "https://nas.local", "apiKey": "…" }
```

Keep that file out of git. Write each value as the module gets it, such as `{ "start": "22:00", "end": "07:00" }` for a `timeRange`. For a private link, write `[{ "id": "family", "label": "Family", "url": "https://…" }]`.

[Commands](../reference/commands.md#haku-dev) has the options for history, calendars, photos and search.

## On your displays

[`haku dev --server`](../make-an-extension.md#7-try-it-on-your-own-haku) sends each save to your own Haku.
