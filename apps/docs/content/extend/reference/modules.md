---
title: Module API
description: What a module exports, and what ctx gives it.
---

A module exports these handlers with `defineRuntimeModule` from `haku-sdk/runtime`. Only `catalog` and `refresh` are needed.

## Handlers

### catalog

```ts
catalog(ctx: RuntimeContext): RuntimeResource[]
```

Lists the resources. Runs when the connection starts.

### refresh

```ts
refresh(ctx: RuntimeContext, keys: string[]): RuntimeReport[]
```

Reads up to 20 resources, every `refreshSeconds`.

### follow

```ts
follow(ctx: RuntimeContext, keys: string[]): void
```

With `live: 'used'`, hears the keys of every resource in use, whenever that changes and each time the connections are back. Ask the service for those and stop the rest. Haku then calls `refresh` for the new ones, or for all of them after a reconnect.

### invoke

```ts
invoke(ctx: RuntimeContext, request: { key: string; capability: string; action: string; args: Record<string, unknown> }): 'accepted' | 'declined'
```

Someone used a control. Needs `actions: true`.

### message

```ts
message(ctx: RuntimeContext, events: RuntimeConnectionEvent[]): RuntimeReport[]
```

What arrived on the module's connections, in order. Returns the values that changed.

### history

```ts
history(ctx: RuntimeContext, request: RuntimeHistoryRequest): RuntimeHistory | null
```

A resource's past, for a chart, or null when it has none. Needs a `history` offer.

### report

```ts
report(ctx: RuntimeContext, request: RuntimeReportRequest): Record<string, unknown> | null
```

One widget's own report, for an input that passes its `settings`, such as a list filtered and sorted as the widget asks. Return the value alone, in the capability's shape, or null when what `refresh` reports will do. Haku asks about once a minute while the widget shows, and whenever the resource reports something new, so answer from what you fetched before where you can.

### calendar

```ts
calendar(ctx: RuntimeContext, request: RuntimeCalendarDates): RuntimeCalendarAnswer | null
```

A calendar's events for the dates a widget shows, which can be months away. Return `ctx.readCalendar`'s answer as it is, or a list of events, or null when it can't be read now. Haku leaves out events on other dates.

### options

```ts
options(ctx: RuntimeContext, key: string, request: RuntimeSettingSearch): readonly RuntimeSettingOption[] | RuntimeSettingAnswer
```

Answers a search for a `choices` setting, a `choice` with `search` or a form, with the matches. `ctx.settings` holds the Owner's unsaved values. An error's message shows in Studio.

### check

```ts
check(ctx: RuntimeContext, request: { key: string; id: string }): RuntimeAddressCheck
```

Reads a link the Owner pasted for an `addresses` setting, before Haku saves it. `label` is the name to save it under, and `detail` says what it holds, such as "42 events". Throw a sentence the Owner can act on when it is wrong.

### identify

```ts
identify(ctx: RuntimeContext, key: string): string | null
```

Says what answers at the address the Owner typed in an `address` setting, such as "Jellyfin 10.11.6", for its Test button. Return null when it isn't your service, or throw a sentence the Owner can act on. `ctx.settings` holds only that address, and no secret is filled in yet, so ask for something the service tells anyone.

### browse

```ts
browse(ctx: RuntimeContext, request: { path: string | null; cursor: string | null; today: string }): RuntimePhotoPage
```

What the Owner can pick: the top of the source for a null `path`, or what a collection's `path` holds. `today` is the household's date, such as 2026-12-22.

### search

```ts
search(ctx: RuntimeContext, request: { query: string; cursor: string | null }): RuntimePhotoPage
```

Finds photos by text, with `runtime.photos.search`.

### resolve

```ts
resolve(ctx: RuntimeContext, request: { picks: RuntimePhotoPick[]; cursor: string | null; today: string }): RuntimeResolvedPhotos
```

The photos these picks hold now, a page at a time. `missing` lists picks that no longer exist, such as a deleted album.

### signIn

The steps of a code sign-in the module writes itself, with `oauth.flow: 'module'`.

```ts
signIn?: RuntimeSignIn<Settings>
```

## ctx

Every handler gets `ctx` first.

### ctx.fetch

```ts
ctx.fetch(url: string | URL, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<RuntimeResponse>
```

Requests a declared host or local device. A redirect comes back as the answer.

### ctx.readCalendar

```ts
ctx.readCalendar(url: string | URL, options): Promise<RuntimeCalendar>
```

Reads a calendar file (iCalendar, `.ics`) of up to 10 MiB, under the same rules as `fetch`, and returns its events between `start` and `end`, earliest first. Repeating events come as one event per date. Throws when the answer isn't a calendar; any other answer than success has `ok: false` and no events. Haku keeps the file for two minutes, so asking for other dates costs no second download.

### ctx.readTasks

```ts
ctx.readTasks(url: string): Promise<RuntimeTaskList>
```

Reads a task list on a CalDAV server the Owner signed in to: a saved address with `tasks`. `items` and `open` are a `tasks.list.v1` report as they are. Any other answer than success has `ok: false` and no tasks. Asking often is fine: Haku fetches the list only when the server says it changed.

### ctx.setTaskDone

```ts
ctx.setTaskDone(url: string, id: string, done: boolean): Promise<{ status: number; ok: boolean }>
```

Marks a task of such a list done or not done, by the `id` it was read with. A repeating task goes on to its next date, and for a day `done: false` brings the one that was ticked back. `ok` is false when the server refuses, such as for a list the Owner may only read, or when the task is gone. Needs `runtime.actions`.

### ctx.secret

```ts
ctx.secret(key: string): string
```

A handle for a secret setting, or `oauth` for the sign-in's access token. Haku puts the value in only where it may go.

### ctx.hasSecret

```ts
ctx.hasSecret(key: string): boolean
```

Whether the Owner filled in a secret setting, for one they may leave out.

### ctx.address

```ts
ctx.address(key: string, id: string): string
```

Stands for a link the Owner saved in an `addresses` setting. Pass it to `fetch` or `readCalendar` as the whole URL, with nothing added; Haku fills the link in, and it goes nowhere else.

### ctx.keyRejected

```ts
ctx.keyRejected(reason?: string): Error
```

An error to throw when the service refuses the Owner's API key, for an extension that declares `apiKey`. `reason` is one sentence the Owner can act on, such as the permission the key is missing. The connection stops until they replace the key, so throw an ordinary error when the service is only busy or down.

### ctx.fieldError

```ts
ctx.fieldError(field: string, message: string): Error
```

An error to throw in `options` when one field of the form is wrong, such as a flight number nobody knows. Studio shows `message` at that field.

### ctx.settings

```ts
ctx.settings: Settings
```

What the Owner entered. Secrets are left out: see `secret`.

### ctx.household

```ts
ctx.household: { latitude: number; longitude: number; timeZone: string } | null
```

The household location, rounded when the Owner chose approximate, or null without one.

### ctx.oauth

The Owner's sign-in, or null for an extension without one. `renew` gets a new access token now, for when the service refuses the current one before it expires. It throws when the sign-in is over, as it is at once for a service that gives a single lasting token: the connection then stops until the Owner signs in again.

```ts
oauth: { signedIn: boolean; renew(): Promise<void> } | null
```

### ctx.store

JSON values that survive a restart, under keys of up to 128 characters. Encrypted, and deleted with the connection.

```ts
store: {
  get<T = unknown>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
}
```

### ctx.connections

WebSocket and MQTT connections, up to 4. Haku keeps them open, and `message` hears them.

```ts
connections: {
  open(name: string, url: string, options?: { headers?: Record<string, string>; protocols?: string[]; subscribe?: string[]; username?: string; password?: string; answerBytes?: number; skipLarge?: boolean }): Promise<unknown>
  /**
   * Sends a JSON request over a WebSocket and waits for the message that carries its id back. Haku sets the `id`.
   * Name a long `list` by its path, such as `result.items`, to read it in pages of up to 250 items with only `fields`.
   */
  request<Item = Record<string, unknown>>(name: string, message: Record<string, unknown>, options?: { list?: string; fields?: string[]; timeoutMs?: number }): Promise<RuntimeAnswer<Item>>
  send(name: string, data: string | Uint8Array | ArrayBuffer): Promise<unknown>
  publish(name: string, topic: string, data: string | Uint8Array | ArrayBuffer, options?: { retain?: boolean }): Promise<unknown>
  subscribe(name: string, topics: string | string[]): Promise<unknown>
  close(name: string): Promise<unknown>
}
```

### ctx.resources

Changes the resources without listing them all again. During `catalog` it adds a page to the list, for a catalog too long for one result. After that it adds, changes or retires single resources, and new ones are refreshed at once.

```ts
resources: {
  upsert(resources: RuntimeResource | RuntimeResource[]): Promise<void>
  retire(keys: string | string[]): Promise<void>
  /**
   * Has Haku call `catalog` again soon and take the answer as the new list, for when the service's own list changed.
   * Resources it keeps stay bound to their widgets, the others retire, and everything in use is read again.
   */
  reload(): Promise<void>
}
```

### ctx.exchange

```ts
ctx.exchange(url: string, data: string | Uint8Array | ArrayBuffer, options?): Promise<{ data: string | Uint8Array; complete: boolean }>
```

One request and answer over raw TCP or UDP to a local device.

### ctx.events

Events displays can react to, of the kinds in `runtime.events`, each about one of your resources. Raising one again with the same `dedupe` while it is live refreshes it. At most 10 a minute and 4 at once.

```ts
events: {
  raise(kind: string, options: { key: string; dedupe?: string; payload?: unknown }): Promise<string>
  resolve(id: string): Promise<void>
}
```

### ctx.log

```ts
ctx.log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void
```

Writes a line to the log on the connection's page.

### ctx.now

```ts
ctx.now(): number
```

The time, to the second.

### ctx.time

Dates in a time zone, the household's by default. They throw for something that is not a date or a zone.

```ts
time: {
  /** The date it is there at that time, such as 2026-12-22. */
  date(at: string | number | Date, zone?: string): string
  /** When that date starts there, as a UTC time. */
  midnight(date: string, zone?: string): string
}
```

## Types

### RuntimeResource

Something the Owner can pick for a widget.

```ts
type RuntimeResource = {
  /** Keep it the same between runs: widgets are bound to it. */
  key: string
  label: string
  /** What it reports, such as `sensor.number.v1`. */
  capabilities: string[]
  /**
   * A Material Symbol, or one of the extension's own icons as `'<extension id>:<icon>'`. Widgets with an icon
   * setting start with it.
   */
  icon?: string
  /** The service's own icon when Haku has no drawing for it, such as `mdi:ray-vertex`. Studio names it beside `icon`. */
  requestedIcon?: string
  /** What kind of device it is, in lower case, such as `battery` or `energy`. Studio lists resources that suit a widget first by it. */
  deviceClass?: string
  /** With `runtime.live`: also read it with `refresh` every `refreshSeconds`, for a value the service doesn't push. */
  timed?: boolean
  /** A calendar's own colour, as `#rrggbb`. The Owner can pick another in Studio. */
  color?: string
  /** Where it sits in pickers, lowest first. */
  order?: number
  /** Your own widgets start with this one when they are added, such as the whole server rather than one part of it. Only for capabilities your extension defines. */
  default?: boolean
  /** The key of the device this resource is a part of. */
  partOf?: string
}
```

### RuntimeReport

One report: a capability's value for a resource, or null when it is unavailable.

```ts
type RuntimeReport = { key: string; capability: string; value: unknown }
```

### RuntimeResponse

```ts
type RuntimeResponse = {
  status: number
  ok: boolean
  headers: Record<string, string>
  text(): Promise<string>
  json<T = unknown>(): Promise<T>
}
```

### RuntimeCalendarQuery

```ts
type RuntimeCalendarQuery = {
  /** Dates such as `2026-12-22`, midnight in `zone`, or times with an offset. The end is exclusive, at most 400 days on. */
  start: string
  end: string
  /** An IANA time zone. The household's by default. */
  zone?: string
  /** 1 to 500, which is the default. */
  maxItems?: number
  headers?: Record<string, string>
}
```

### RuntimeCalendarEvent

```ts
type RuntimeCalendarEvent = {
  /** The same for the same event on the same date each time the file is read. */
  id: string
  /** "Busy" for an event without one. */
  title: string
  /** UTC times. An all-day event runs from midnight to midnight in `zone`, and has its dates too. Ends are exclusive. */
  start: string
  end: string
  allDay: boolean
  startDate?: string
  endDate?: string
  location: string | null
}
```

### RuntimeCalendar

```ts
type RuntimeCalendar = {
  status: number
  ok: boolean
  headers: Record<string, string>
  /** The calendar's own name, when the file has one. */
  name: string | null
  events: RuntimeCalendarEvent[]
  /** Whether there were more than `maxItems`. */
  truncated: boolean
}
```

### RuntimeTask

One task of a list on a server the Owner signed in to, in the shape of `tasks.list.v1`.

```ts
type RuntimeTask = {
  /** The same each time the list is read. Each date of a repeating task has its own. */
  id: string
  title: string
  done: boolean
  /** A date, or a time with the household's offset when `timed` is true. */
  due: string | null
  timed: boolean
  doneAt?: string
}
```

### RuntimeTaskList

```ts
type RuntimeTaskList = {
  status: number
  ok: boolean
  /** Up to 80, in the list's own order: those due first, and up to 20 finished in the last week. */
  items: RuntimeTask[]
  /** Every unfinished task, also those that didn't fit. */
  open: number
}
```

### RuntimeCalendarDates

What `calendar` is asked for: one resource and civil dates in `zone`, the end exclusive, at most 160 days.

```ts
type RuntimeCalendarDates = { key: string; start: string; end: string; zone: string; maxItems: number }
```

### RuntimeCalendarAnswer

An all-day event runs between the household's midnights, or names its dates in `startDate` and `endDate`.

```ts
type RuntimeCalendarAnswer = {
  events: (Pick<RuntimeCalendarEvent, 'title' | 'start' | 'end' | 'allDay'> & Partial<RuntimeCalendarEvent>)[]
  /** Whether there were more events than `maxItems`. */
  truncated?: boolean
  ok?: boolean
}
```

### RuntimeConnectionEvent

What happened on a connection the module opened. `open` comes after Haku reconnects. `dropped` has the connection `*` and says how many messages were discarded while the module was busy. `skipped` stands where a message too large to hand over was, on a connection opened with `skipLarge`.

```ts
type RuntimeConnectionEvent = {
  connection: string
  type: 'open' | 'message' | 'closed' | 'dropped' | 'skipped'
  topic?: string
  reason?: string
  dropped?: number
  data?: string | Uint8Array
}
```

### RuntimeSettingChoice

One item of a `choices` setting, as the Owner saved it.

```ts
type RuntimeSettingChoice = { value: string; label: string; detail?: string; code?: string }
```

### RuntimeSettingAddress

One link of an `addresses` setting: `ctx.address(key, id)` asks for it. The link itself stays with Haku.

```ts
type RuntimeSettingAddress = {
  id: string; label: string; host: string
  /** For a calendar on a server the Owner signed in to: its account, and its own colour. Read it with `ctx.readCalendar`. */
  account?: string; color?: string
  /** It is a task list on that server, not a calendar. Read it with `ctx.readTasks`. */
  tasks?: true
}
```

### RuntimeSettingRange

A `dateRange` setting, with its last day included, or a `timeRange`, which may cross midnight. Days are `2027-02-12` and times `07:30`.

```ts
type RuntimeSettingRange = { start: string; end: string }
```

### RuntimeSettingField

A field of a form, in the shape a setting of its type has, or null when it is empty or doesn't show.

```ts
type RuntimeSettingField = string | number | boolean | null | readonly string[] | RuntimeSettingRange | RuntimeSettingChoice
```

### RuntimeSettingItem

One item of a `list` setting: its fields by key. `id` stays the same when the Owner edits it, so use it in resource keys.

```ts
type RuntimeSettingItem = { id: string; [field: string]: RuntimeSettingField }
```

### RuntimeSettingPlace

A `location` setting at the precision Haku granted.

```ts
type RuntimeSettingPlace = { latitude: number; longitude: number }
```

### RuntimeSettingValue

A setting's value: text, a number for a `number`, minutes for a `duration`, a boolean for a `toggle`, the saved items of a `choices`, `list` or `addresses` setting, the picked values of a `choice` with `multiple`, the item of one with `search`, a start and end for a range, a place (or null for None) for a `location` setting, or null when unset. Secrets are absent.

```ts
type RuntimeSettingValue = string | number | boolean | null | readonly RuntimeSettingChoice[] | readonly RuntimeSettingAddress[] | readonly RuntimeSettingItem[] | readonly string[] | RuntimeSettingChoice | RuntimeSettingRange | RuntimeSettingPlace
```

### RuntimeAddressCheck

What `check` found at a link. Both are optional, up to 120 characters.

```ts
type RuntimeAddressCheck = { label?: string | null; detail?: string | null }
```

### RuntimeSettingEnd

One end of a match, such as a departure: `text` is the large part, such as `02:15`, and `note` a word under it, such as `HND`. Up to 16 characters each.

```ts
type RuntimeSettingEnd = { text: string; note?: string }
```

### RuntimeSettingValues

Values for some of a form's fields, in the shape the module gets them.

```ts
type RuntimeSettingValues = Record<string, RuntimeSettingField>
```

### RuntimeSettingOption

One match for a search. `group` heads a run of matches, such as "Nearest first". `code` is what Studio shows before the label, up to 12 characters; without one it shows the value. In a form, a match with a `start` and an `end` is drawn as a journey between them: `note` is a short text under the code, such as the airline, and `length` what it takes, such as `7h 25m`. The list still shows the label and detail. `next` offers to add another once this one is added, with a form already filled in, such as the way back. `form` is the key of one of the setting's `forms`, and the form that was filled in without one.

```ts
type RuntimeSettingOption = {
  value: string; label: string; detail?: string; meta?: string; group?: string; code?: string
  note?: string; start?: RuntimeSettingEnd; end?: RuntimeSettingEnd; length?: string
  next?: { label: string; detail?: string; form?: string; fields: RuntimeSettingValues }
}
```

### RuntimeSettingAnswer

The matches, at most 50, with what to say beside them. For a form without the right match, `try` lists up to four changes that would find one, such as `[{ date: '2027-02-12' }]`: Studio shows each as a button.

```ts
type RuntimeSettingAnswer = { options: readonly RuntimeSettingOption[]; message?: string; try?: readonly RuntimeSettingValues[] }
```

### RuntimeSettingSearch

What `options` is asked. In a search box, `query` is what the Owner typed, and empty when the box opens. For a form, `fields` holds its values, and `form` is its key when the setting has several. `field` is the key of a form's field when the search is for that field alone, and null otherwise.

```ts
type RuntimeSettingSearch = { query: string; form: string | null; field: string | null; fields: Record<string, any> }
```

### RuntimeAnswer

The answer to `ctx.connections.request`.

```ts
type RuntimeAnswer<Item = Record<string, unknown>> = {
  /** The request's id. A service that streams, such as Home Assistant, repeats it on every message of a subscription. */
  readonly id: number
  /** The whole message, without the items of the list it was asked to page. */
  readonly answer: any
  /** How many items the list had, and how many were left out because one alone is over 256 KiB. */
  readonly total: number
  readonly skipped: number
  /** The list, a page at a time. It can be read once. */
  pages(): AsyncIterable<Item[]>
}
```

### RuntimeHistoryRequest

What `history` is asked for: one resource and a period that `runtime.history` offers.

```ts
type RuntimeHistoryRequest = {
  key: string
  kind: 'sample' | 'envelope' | 'delta' | 'state'
  /** UTC instants, half-open. */
  window: { start: string; end: string }
  windowName: '6h' | '24h' | '7d' | 'localDay' | 'local7d' | 'local14d' | 'localMonth'
  resolution: 'raw' | 'minute' | 'hour' | 'day'
  maxItems: number
  zone: string
}
```

### RuntimeReportRequest

What `report` is asked for: one resource, one of its capabilities, and the settings the widget passes, by name.

```ts
type RuntimeReportRequest = {
  key: string
  capability: string
  settings: Record<string, string | number | boolean | null | string[]>
}
```

### RuntimeHistory

A resource's past as a module returns it: the list for its kind (`samples`, `buckets` or `intervals`), and when the service was recording.

```ts
type RuntimeHistory = {
  unit: string
  /** What it measures. The key, unless you say. */
  metric?: string
  /** When the service was recording. Any other time shows as a gap. */
  coverage?: Span[]
  gaps?: (Span & { reason: 'outage' | 'truncated' | 'unknown' | 'reset' })[]
  /** The time the data runs to. Now, unless you say. */
  asOf?: string
  /** When Haku should ask again. After `refreshSeconds`, unless you say. */
  freshUntil?: string
  samples?: { at: string; value: number | null }[]
  buckets?: (Span & ({ first: Point; last: Point; min: Point; max: Point; count: number; mean?: number } | { delta: number | null; partial: boolean; reset: boolean }))[]
  intervals?: { start: string; end: string | null; state: 'open' | 'closed' | 'unknown'; carryIn: boolean }[]
}
type Span = { start: string; end: string }
type Point = { at: string; value: number }
```

### RuntimePhotoImage

Where Haku fetches an image from: a URL, or one with headers. `ctx.secret` works in both. Haku fetches it, not the module.

```ts
type RuntimePhotoImage = string | { url: string; headers?: Record<string, string> }
```

### RuntimePhotoPick

Something to show: a collection, or a single photo (`photo`). `kind` is one of `runtime.photos.picks`.

```ts
type RuntimePhotoPick = { kind: string; id?: string }
```

### RuntimePhotoCollection

A collection the Owner can pick. Give a `path` to let them look inside with `browse`. `group` heads a run of them.

```ts
type RuntimePhotoCollection = RuntimePhotoPick & { label: string; detail?: string; count?: number; thumbnail?: RuntimePhotoImage; path?: string; group?: string }
```

### RuntimePhotoThumbnail

A photo in Studio's picker. `image` is a small copy for a grid, and `takenAt` puts it under its day.

```ts
type RuntimePhotoThumbnail = { id: string; image: RuntimePhotoImage; label?: string; width?: number; height?: number; takenAt?: string }
```

### RuntimePhotoPage

Up to 200 collections and 200 photos. `next` is passed back as `cursor` for more.

```ts
type RuntimePhotoPage = { collections?: RuntimePhotoCollection[]; photos?: RuntimePhotoThumbnail[]; next?: string | null }
```

### RuntimePhoto

A photo to show. Its size is as shown, after rotation. `focus` is the point to keep when it is cropped, from 0 to 1.

```ts
type RuntimePhoto = {
  id: string; width: number; height: number; image: RuntimePhotoImage
  focus?: { x: number; y: number }; takenAt?: string; place?: string; album?: string; people?: string[]
}
```

### RuntimeResolvedPhotos

One page of `resolve`. Haku keeps up to 5,000 photos in all.

```ts
type RuntimeResolvedPhotos = { photos: RuntimePhoto[]; missing?: RuntimePhotoPick[]; next?: string | null }
```

### RuntimeSignInCode

What `signIn.start` returns: the code to show the Owner, and where they enter it.

```ts
type RuntimeSignInCode = {
  code: string
  /** The page to open, such as `https://plex.tv/link`. */
  url: string
  /** The same page with the code filled in, when the service has one. */
  completeUrl?: string
  /** How long the code works, up to 1,800. 600 unless you say. */
  expiresSeconds?: number
  /** How often to call `poll`, from 1 to 60. 5 unless you say. */
  pollSeconds?: number
  /** Anything `poll` needs, such as the code's ID. */
  state?: unknown
}
```

### RuntimeSignIn

A code sign-in with steps of the service's own, for `oauth.flow: 'module'`. Haku shows the code, asks until the Owner approved it, and keeps the token: the module sees it once, in `poll`. These run apart from the other handlers, and share only `ctx.settings` and `ctx.store` with them.

```ts
type RuntimeSignIn<Settings extends Record<string, RuntimeSettingValue> = Record<string, RuntimeSettingValue>> = {
  /** Gets a code. */
  start(ctx: RuntimeContext<Settings>): RuntimeSignInCode | Promise<RuntimeSignInCode>
  /** Asks whether the Owner approved it. `state` is what `start` returned. */
  poll(ctx: RuntimeContext<Settings>, state: any): RuntimeSignInAnswer | Promise<RuntimeSignInAnswer>
  /** Signs out at the service. `ctx.secret('oauth')` still stands for the token here. */
  end?(ctx: RuntimeContext<Settings>): void | Promise<void>
}
```

### RuntimeSignInAnswer

```ts
type RuntimeSignInAnswer = 'waiting' | 'denied' | 'expired' | { token: string }
```
