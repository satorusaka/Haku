---
title: haku.config.ts
description: Every key an extension can set.
---

Keys marked * are needed. [Settings and secrets](../modules/settings.md) and [Requests](../modules/requests.md) show them in use.

## The extension

| Key | Type | |
| --- | --- | --- |
| `id` * | `string` | Its name, such as `demo.air`. It never changes |
| `title` * | `string` | Its name in Studio |
| `description` | `string` | One line on what it brings, up to 160 characters |
| `version` * | `string` | This release, such as `1.2.0` |
| `repository` * | `string` | Where it lives on GitHub, such as `example/haku-air`, in lower case |
| `haku` * | `string` | The oldest Haku it works on. `haku build` says when it needs a newer one |
| `icon` | `IconName` | A Material Symbol |
| `iconFile` | `string` | Its own icon: a 512×512 PNG, up to 256 KB, in place of `icon` |
| `icons` | `string` | A folder of SVGs its widgets use as icons, named `<extension id>:<name>` |
| `images` | `string` | A folder of pictures only its own widgets show, named `<extension id>:<name>` |
| `credit` | `{ label: string; url: string }` | A service that asks for a credit, linked in Studio |
| `widgets` | `WidgetManifest[]` | Up to 24, from `widget` |
| `complications` | `ComplicationManifest[]` | Up to 24, from `defineComplication`. Needs Haku 0.3.0 |
| `capabilities` | `CapabilityDefinition[]` | Up to 24, from `defineCapability` |
| `settings` | [list](#settings) | What the Owner enters, up to 24 |
| `apiKey` | `{ setting: string; create?: { url: string } \| { setting: string; path: string } }` | The secret setting that holds an API key, and the page that creates one: a `url`, or a `path` on the address in another setting |
| `runtime` | [object](#runtime) | The module, and what it may reach. The Owner approves it |

## Settings

| Key | Type | |
| --- | --- | --- |
| `key` * | `string` | The name the module reads it by |
| `label` * | `string` | Its name in the form |
| `type` | `'number' \| 'duration' \| 'text' \| 'toggle' \| 'choice' \| 'list' \| 'date' \| 'time' \| 'color' \| 'dateRange' \| 'timeRange' \| 'address' \| 'choices' \| 'location' \| 'addresses'` | What it holds. `text` unless you say |
| `icon` | `IconName` | A Material Symbol |
| `help` | `string` | One line under the field |
| `section` | `string` | Fields with the same section share a card |
| `visibleWhen` | [object](#visiblewhen) | Shows the field only for a value of another |
| `secret` | `boolean` | Text only. Stored encrypted, and never shown again |
| `required` | `boolean` | True unless you say |
| `default` | `string \| number \| boolean \| string[] \| { start: string; end: string }` | What it starts with. Not for text, dates, addresses or lists |
| `maxLength` | `number` | For text: up to 4,096. 256 unless you say |
| `options` | `{ value: string; label: string }[]` | For a choice: 2 to 32 |
| `min` | `string \| number \| { days: number }` | For a number or a duration, or the first day to pick: `today`, a date, or `{ days: 7 }` from today |
| `max` | `string \| number \| { days: number }` | Like `min`, for the other end |
| `step` | `number` | For a number or a duration |
| `unit` | `string` | For a number, such as `min` |
| `placeholder` | `string` | For text or an address: an example. For `choices` and a choice with `search`: what to search for |
| `maxItems` | `number` | Needed for `choices` and `list`, up to 50, and `addresses`, up to 20 |
| `sorted` | `boolean` | For `choices`: Studio keeps the list in the order of its values, such as dates |
| `item` | `string` | For a list with `fields`: what one is, such as `flight` for "Add a flight" |
| `fields` | `list` | For `choices`: what to ask before searching. For `list`: what an item holds. Up to 6, declared like settings |
| `forms` | `list` | For `choices`: up to 4 forms as tabs, instead of `fields`. Each has a `key`, a `label`, `fields`, and two of them to `swap` |
| `find` | `'auto'` | For a form: `auto` looks things up once it is filled in, without a button |
| `multiline` | `boolean` | For text: several lines |
| `multiple` | `boolean` | For a choice: the Owner may pick several |
| `search` | `boolean` | For a choice: the Owner searches your service for one thing, instead of `options` |
| `slider` | `boolean` | For a number with `min` and `max` |
| `allowNone` | `boolean` | For a location: whether None is a choice. True unless you say |
| `addresses` | [object](#links) | For `addresses`: what a link is and where to find it |

## visibleWhen

| Key | Type | |
| --- | --- | --- |
| `key` * | `string` | The other setting |
| `equals` * | `string \| boolean` | The value it must have |

## Links

| Key | Type | |
| --- | --- | --- |
| `item` * | `string` | What one is, such as `calendar` for "Add a calendar" |
| `guides` * | [list](#guides) | How to find one, with a tab for each service, up to 6 |

## Guides

| Key | Type | |
| --- | --- | --- |
| `title` * | `string` | The service |
| `steps` | `string[]` | Up to 6. They take `**bold**` and links |
| `field` | `string` | The label of the box. `Address` unless you say |
| `note` | `string` | One line under the box |
| `account` | `{ server?: string; title?: string; username?: string; password?: string; note?: string; tasks?: boolean; refused?: string }` | For CalDAV calendars: Haku signs in to the server, and the Owner picks from its calendars |
| `link` | `{ label: string; steps: string[]; field?: string; note?: string }` | With `account.server`: how to paste a link instead |

## Runtime

| Key | Type | |
| --- | --- | --- |
| `module` * | `string` | Its entry file, such as `src/module.ts` |
| `refreshSeconds` | `number` | How often Haku calls `refresh`, 15 to 86,400. 30 unless you say |
| `network` | [list](#network) | The hosts it calls, up to 32 |
| `local` | [list](#local-devices) | Devices on the Owner's network, up to 8 |
| `addresses` | `{ setting: string; purpose: string }[]` | The `addresses` settings whose links it reads, up to 4 |
| `sendTo` | `Record<string, string[]>` | Where each secret may go: hosts, and devices as `local:<setting>` |
| `actions` | `boolean` | Its widgets have controls, so Haku calls `invoke` |
| `live` | `boolean \| 'used'` | Values arrive over its connections. With `used`, only for what widgets show |
| `location` | `{ precision: 'coarse' \| 'precise'; purpose: string }` | The household's location: `coarse` is approximate |
| `storageBytes` | `number` | How much `ctx.store` holds, up to 16 MB. 1 MB unless you say |
| `storageVersion` | `number` | Raise it when you change what you store. Going back to an older release then restores what that one had |
| `oauth` | [object](#oauth) | Signs the Owner in to a service |
| `history` | [list](#history) | The history it can answer |
| `calendar` | `boolean` | It answers `calendar` |
| `events` | [list](#events) | The events it raises |
| `photos` | [object](#photos) | It offers photos |
| `pictures` | `{ purpose: string }` | Its pictures can come from any website, and why |

## Network

| Key | Type | |
| --- | --- | --- |
| `host` * | `string` | A host name, such as `api.example.com` |
| `purpose` * | `string` | Why, for the Owner |

## Local devices

| Key | Type | |
| --- | --- | --- |
| `setting` * | `string` | The setting with its address |
| `protocols` * | `('http' \| 'https' \| 'ws' \| 'wss' \| 'mqtt' \| 'mqtts' \| 'tcp' \| 'udp')[]` | What it speaks |
| `ports` | `number[]` | Ports to use besides the one the Owner typed |
| `topics` | `string[]` | For MQTT: the topics it may use, such as `home/+/state` |
| `purpose` * | `string` | Why, for the Owner |

## OAuth

| Key | Type | |
| --- | --- | --- |
| `provider` * | `string` | Its name, such as `Spotify` |
| `flow` | `'code' \| 'module' \| 'device'` | `code` sends the Owner to the service and back. `device` shows a code to enter there, and `module` a code your module asks for. `code` unless you say |
| `address` | `string` | For a service the Owner runs: the setting with its address. The URLs are then paths on it |
| `authorizeUrl` | `string` | Where the Owner signs in, for `code` |
| `deviceUrl` | `string` | Where Haku gets the code, for `device` |
| `tokenUrl` | `string` | Where Haku gets tokens. Its host must be in `network`. Not for `module` |
| `revokeUrl` | `string` | Where Haku ends a sign-in |
| `scopes` | `string[]` | What to ask for |
| `clientId` | `string` | The setting with the client ID, or `haku:address` for a service that knows apps by their address. Not for `module` |
| `clientSecret` | `string` | The secret setting with the client secret |
| `clientAuth` | `'body' \| 'basic'` | How the token URL takes them. `basic` unless you say |
| `authorizeParams` | `Record<string, string>` | More to send when signing in |
| `sendTo` * | `string[]` | Where the access token may go |
| `purpose` * | `string` | Why, for the Owner |

## History

| Key | Type | |
| --- | --- | --- |
| `kind` * | `'state' \| 'sample' \| 'envelope' \| 'delta'` | What the history is made of |
| `windows` * | `('6h' \| '24h' \| '7d' \| 'localDay' \| 'local7d' \| 'local14d' \| 'localMonth')[]` | How far back it goes |
| `resolutions` * | `('day' \| 'minute' \| 'hour' \| 'raw')[]` | How fine it is |
| `maxItems` * | `number` | The most it returns: up to 400 samples, 64 envelopes, 168 deltas or 200 states |

## Events

| Key | Type | |
| --- | --- | --- |
| `kind` * | `string` | `media.playing`, `calendar.starting` or `safety.smoke` |
| `suggests` | `'none' \| 'rotate' \| 'cover'` | What a display does until someone changes it: shows the cover, turns to the page, or nothing |
| `ends` | `'action' \| 'resolve' \| 'timeout'` | What ends it: `ctx.events.resolve`, a time, or a person |
| `timeoutMs` | `number` | With `timeout`: 5,000 to 600,000 |

## Photos

| Key | Type | |
| --- | --- | --- |
| `picks` * | `string[]` | What the Owner can pick, such as `album` |
| `search` | `boolean` | It answers `search` |
