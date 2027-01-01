---
title: Testing API
description: Everything in haku-sdk/testing.
---

[Test your module](../modules/testing.md) shows it in use.

## startModule

Builds the module and starts it in the sandbox Haku uses, with the same checks and limits.

| Option | Type | |
| --- | --- | --- |
| `root` | `string` | The folder with haku.config.ts. By default the nearest one above the test file |
| `extension` | `ExtensionConfig` | An extension to test instead of the folder's haku.config.ts. Its module path is still relative to `root` |
| `settings` | `Record<string, SettingInput>` | What the Owner entered, secrets included. A list or a location is given as an object |
| `household` | `{ latitude: number; longitude: number; timeZone: string } \| null` | The household's location. Haku rounds it when the extension declares a coarse one |
| `timeZone` | `string` | The household's time zone, for an extension that doesn't ask for its location |
| `now` | `string \| number \| Date` | The time the module starts at. It moves only when the test moves it. Now, by default |
| `store` | `Map<string, string>` | Stored entries from an earlier run, to test a restart: pass that module's `store` |
| `signedIn` | `string` | The access token of a signed-in Owner, for an extension with `runtime.oauth` |
| `respond` | `(request: ModuleRequest) => Response \| Promise<Response>` | Answers the module's HTTP requests. Each one already passed Haku's checks, and has the secrets it may carry filled in. Throw to act out a service that can't be reached. Without it, every request fails |
| `route` | `(hostname: string) => { address: string; port: number }` | Where sockets go, for a module that uses `ctx.connections` or `ctx.exchange`: a server the test runs |
| `limits` | `Partial<RunnerLimits>` | Limits to change. Haku's own apply by default, and a test that lifts one no longer proves it |

## What it returns

| Name | Type | |
| --- | --- | --- |
| `catalog()` |  | What Haku lists for the connection. Throws `ModuleError` when it would refuse a resource |
| `resources` | `RuntimeResource[]` | What Haku lists now: the last `catalog()` and what the module changed with `ctx.resources` since |
| `reloads` | `number` | How often the module asked with `ctx.resources.reload()` for Haku to call `catalog` again. The test calls it |
| `refresh(keys?: string[])` |  | Reads the given resources, or everything listed. Throws when Haku would refuse a report |
| `follow(keys: string[])` |  | Says which resources are in use, for a module with `live: 'used'`, and reads those |
| `deliver()` |  | Hands the module what arrived on its connections since the last call, and returns what it reports |
| `invoke(request: { key: string; capability: string; action: string; args?: Record<string, unknown> })` |  | Sends an action, as when someone taps a control |
| `search(setting: string, query?: string, at?: { form?: string; field?: string })` |  | Searches a `choices` setting or a `choice` with `search` as the Owner types, and answers with the matches. For a search inside a form, name its `field`, and the `form` when there are several |
| `find(setting: string, fields: RuntimeSettingValues, form?: string)` |  | Fills in the form of a `choices` setting, such as `{ number: 'SQ322', date: '2027-02-12' }`, and answers with `options` and any `message` and `try`. Name the `form` when there are several |
| `check(setting: string, id: string)` |  | Asks the module what a link in an `addresses` setting is, as when the Owner pastes it |
| `identify(setting: string)` |  | Asks the module what answers at an `address` setting, as the Test button does. Throws what the Owner would read when it isn't the service |
| `signIn` | `{ start: () => Promise<SignInCode>; poll: (state: unknown) => Promise<{ token: string } \| 'waiting' \| 'denied' \| 'expired'>; end(): Promise<void> }` | The steps of a sign-in with `flow: 'module'`: `start`, `poll` and `end` |
| `photos` |  | What the module offers with `runtime.photos`: `browse`, `search`, `resolve` and `fetch` |
| `calendar(key: string, start: string, end: string, maxItems?: number)` |  | Asks for a calendar's events between two dates, the end exclusive. Throws when Haku would refuse the answer |
| `report(key: string, capability: string, settings?: { [x: string]: string \| number \| boolean \| string[] \| null })` |  | Asks for the report one widget's `settings` call for. Null when the module leaves it to the resource's own report, as one without a `report` handler does; throws when Haku would refuse it |
| `history(key: string, request: HistoryRequest)` |  | Asks for a resource's history. Null when it has none; throws when Haku would refuse the report |
| `requests` | `ModuleRequest[]` | Every request that passed Haku's checks, oldest first, with secrets filled in |
| `refused` | `{ [x: string]: number }` | What Haku refused to send, by host |
| `logs` | `{ level: string; message: string }[]` | What the module logged |
| `calls` | `{ handler: RunnerHandler; cpuMs: number; wallMs: number }[]` | CPU and wall time of each call so far |
| `events` | `Map<string, RaisedEvent>` | Events the module raised and hasn't resolved |
| `store` | `Map<string, string>` | What the module keeps between restarts |
| `now` | `number` | The time, in milliseconds |
| `advance(ms: number)` |  | Moves the time forward. Stored data ages and the request budget refills as they would |
| `stop()` |  | Ends the sandbox |

## reportProblem

What Haku would refuse in one report for a capability, or undefined when it takes it.

## ModuleError

A handler failed, or answered with something Haku would refuse.
