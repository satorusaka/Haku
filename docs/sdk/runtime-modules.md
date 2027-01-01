# Runtime modules

This page is for people who work on Haku. Extension authors start with [the module guide](../../apps/docs/content/extend/modules/index.md).

**Status** · Preview of [ADR-041](../decisions/ADR-041-sandboxed-extension-code.md): the sandbox (HAK-205), the request checker (HAK-206), connections (HAK-208, HAK-209), the store (HAK-211) and the manifest's `runtime` block (HAK-204). Studio shows what a module can reach before install and asks the Owner to **Install and allow** (HAK-207). The connection's page in Studio shows an **Extension code** section with the module's state, calls, requests, hosts it was refused, memory and its recent log. When a module asks for a precise location, the Owner can switch on **Use approximate location** there, which gives it the household location rounded to about 1 km and restarts it (`PUT /api/v1/integrations/{id}/runtime/location` with `{ "approximate": true }`). When a local device presents a certificate Haku can't verify, such as a NAS's self-signed one, the request is refused and the section lists the device with its SHA-256 fingerprint. The Owner compares it with the device and chooses **Trust certificate**, which pins it for that connection and restarts the module (`PUT /api/v1/integrations/{id}/runtime/certificates` with `{ "origin": "https://192.168.1.40:5001", "fingerprint": "AB:…" }`, or `null` to forget it; at most 16). Only devices at the address the Owner typed are reached at all, so a pin can't open anything else.

A runtime module is a small JavaScript file that connects an outside service to Haku. Haku runs it in QuickJS compiled to WebAssembly, in its own child process with Node's permission model and an empty environment. The module asks Haku for every request, and Haku checks each one against what the module declared.

## Ship a module in an extension

Declare the module and what it may reach under `runtime` in `haku.config.ts`, and what the Owner enters under `settings` ([getting started](../../apps/docs/content/extend/make-an-extension.md)). `haku build` writes both into `haku-extension.json`, where the settings are `connection.settings` and `module` has the built file's digest:

```json
"connection": {
  "household": true,
  "settings": [{ "key": "address", "label": "NAS address" }, { "key": "apiKey", "label": "API key", "secret": true }]
},
"runtime": {
  "module": { "path": "runtime/module.js", "sha256": "<sha-256 of the file>" },
  "refreshSeconds": 30,
  "network": [{ "host": "api.example.com", "purpose": "Weather for your area" }],
  "local": [{ "setting": "address", "protocols": ["https", "wss"], "purpose": "Reads your NAS's status" }],
  "location": { "precision": "coarse", "purpose": "Weather for your area" },
  "sendTo": { "apiKey": ["local:address"] },
  "storageBytes": 1048576,
  "actions": false
}
```

Haku checks the block when it reads the release, and reports problems as issues on `haku-extension.json`:

- A `local` device's `setting` is a non-secret setting, where the Owner types the address.
- `sendTo` keys are secret settings, and each destination is a declared `network` host or `local:<setting>`.
- `addresses` names each `addresses` setting whose links the module reads, and why. See [Private links](#private-links).
- `pictures`, `{ "purpose" }`, lets pictures in a report be on any public website. See [Pictures](#pictures).
- `location` is required when `connection.household` is set, and not allowed otherwise. It says `coarse` (rounded to about 1 km) or `precise`, and why.
- The module is at most 1 MiB of UTF-8 JavaScript, and its digest must match. JSON connectors were retired (HAK-235), so a manifest with `connector` is invalid.

Installing a release with a module needs `allowRuntime: true` in the request, which Studio sends from **Install and allow**; without it Haku answers `RUNTIME_CONSENT_REQUIRED` (422). An update asks again only when it widens what the module may do: a new host, device, protocol, port or MQTT topic, links the Owner enters, pictures from any website, more precise location, a secret sent somewhere new, device control, or more storage. The release preview lists those under `runtimeWidening`, and Studio shows them as **New in** that version with **Update and allow**; until then the installed release keeps running. An update that keeps or narrows its permissions, or only changes the code, applies without asking. The first time, Studio shows a one-time notice that extensions can run code. Haku keeps the module with the release, so a connection always runs the module of the release the Owner installed. To use it, open **Add integration** in Studio: each installed extension with a module has its own card beside the built-in integrations, and its form asks only for a name and the extension's settings. Its address is `haku-runtime://<extension id>`, such as `haku-runtime://example.nas`, and it has no token, so the API takes no `credential` for it. Studio shows the connection as an Extension and lets the Owner rename it or change its settings, not its address. `HAKU_EXTENSION_RUNTIME=off` turns every module off.

## Run a module on your machine

`haku dev`, from [haku-sdk](../../apps/docs/content/extend/make-an-extension.md), runs the module in the same sandbox, with the same request checker and limits, as Haku does (HAK-214). It builds the module from `haku.config.ts`, or takes a folder with a built release. Nothing is installed and no server is needed.

```sh
npx haku dev --settings settings.json --household 1.2857,103.8269,Asia/Singapore --refreshes 2
```

- `--settings` is a JSON file of the values an Owner would type, secrets included. It stays on your machine. Values are checked against their setting types, and defaults fill the rest.
- `--household` gives the location the module asks for.
- `--refreshes` calls refresh up to 10 times. `--key` limits it to the resources you name.

It prints the catalog and each report, with ✓ or ✗ by what Haku would accept, then the requests it refused by host and the module's log. It exits 1 when anything would be dropped.

For type checking, `haku-sdk/runtime` exports `RuntimeModule`, `RuntimeContext` and `defineRuntimeModule`:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

export const { catalog, refresh } = defineRuntimeModule<{ address: string; every: number }>({
  async catalog(ctx) { return [{ key: 'nas', label: 'NAS', capabilities: ['sensor.number.v1'] }] },
  async refresh(ctx, keys) { return keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 12, unit: '%' } })) },
})
```

## Try a module without a release

A server operator can also run modules from a development registry, by name, while writing them:

1. Write a registry file and put the module next to it:

   ```json
   {
     "modules": {
       "sgbus": {
         "module": "sgbus-runtime.js",
         "runtime": {
           "refreshSeconds": 30,
           "network": [{ "host": "datamall2.mytransport.sg", "purpose": "Bus arrival times, stops and routes" }],
           "household": "precise",
           "settings": [{ "key": "accountKey", "secret": true, "sendTo": ["datamall2.mytransport.sg"] }],
           "storageBytes": 8388608
         }
       }
     }
   }
   ```

2. Start Haku with `HAKU_EXTENSION_RUNTIME_DEV` set to the registry file's path. In Compose, mount the folder into the `haku` service and set the variable there. `HAKU_EXTENSION_RUNTIME=off` turns every module off, whatever the registry says.
3. Studio has no form for a development module, so add its connection through the API as the Owner: `POST /api/v1/integrations` with `kind` `extension`, `endpoint` `haku-runtime://sgbus`, the installed extension's `extensionId` and its `settings`. Installed extensions get their own card in Add integration instead.

The registry's `runtime` block is the server's own shape: `household` holds the precision and `settings` lists each setting with its `sendTo`. The connection gives the module the Owner's settings and the household location, which the extension must declare in its manifest.

| Field | Meaning |
| --- | --- |
| `network` | Public host names the module may reach, over HTTPS on port 443 only. DNS answers in private or reserved ranges are refused, and the checked address is the one Haku connects to. |
| `local` | Home-network devices: `{ "setting", "protocols", "ports", "topics", "purpose" }`. The Owner types the device's address in that setting, as a URL (`https://nas.lan`) or a bare `host[:port]`, which takes the first protocol. Haku allows only that host, on the protocols listed (`http`, `https`, `ws`, `wss`, `mqtt`, `mqtts`, `tcp`, `udp`) and on the port typed or one in `ports`. An MQTT device lists the topic filters it may subscribe and publish to in `topics`. Loopback, link-local and Haku's own database and origin are refused, whatever the Owner types. |
| `household` | `none`, `coarse` (rounded to about 1 km) or `precise`. |
| `settings` | The extension's settings the module receives. A `secret` setting reaches the module only as a handle, and `sendTo` lists the hosts, or `local:<setting>` devices, that may receive its value. |
| `storageBytes` | The quota for `ctx.store` in bytes of JSON, at most 16 MiB (default 1 MiB). |
| `storageVersion` | Optional whole number naming the format of what the module keeps in `ctx.store`. Before an update Haku copies each connection's store; rolling back restores that copy unless both releases declare the same `storageVersion` (HAK-513). Raise it when the new code stores things the older code can't read. |
| `actions` | Whether Haku calls `invoke` for display commands. |
| `photos` | Photos the module offers for backgrounds and Photos widgets: `{ "picks", "search" }`. See [Photos](#photos). |
| `pictures` | Pictures in a report may be on any public website: `{ "purpose" }`. See [Pictures](#pictures). |
| `history` | Bounded history the module can fetch from its provider: one offer per kind, `{ "kind", "windows", "resolutions", "maxItems" }`. See [History from the provider](#history-from-the-provider). |
| `live` | `true` when values arrive over the module's connections. Haku then doesn't call `refresh` on a timer. `"used"` does the same for only the resources in use. See [Live values](#live-values). |
| `events` | Host event kinds the module may raise: `{ "kind", "suggests", "ends", "timeoutMs" }`. See [Events](#events). |
| `trustedCertificates` | Registry only: SHA-256 fingerprints of self-signed device certificates, by origin. A refused request names the fingerprint it saw. |

## The module

The built file is a script that sets `globalThis.__module`. `haku build` bundles the entry's exports that way, and stops at any Node-only import. The preset it passes to esbuild is `runtimeModuleBuildOptions` in `haku-sdk/runtime`.

The entry exports handlers, and Haku calls them:

```js
globalThis.__module = {
  // At start. Returns the resources.
  async catalog(ctx) { return [{ key: '83139', label: 'Opp Blk 3', capabilities: ['satorusaka.sgbus.arrivals.v1'], order: 0 }] },
  // Every refreshSeconds, with up to 20 keys a call. A null value marks the resource unavailable.
  async refresh(ctx, keys) { return keys.map(key => ({ key, capability: 'satorusaka.sgbus.arrivals.v1', value: { /* report */ } })) },
  // Optional, with actions: true. Returns 'accepted' or 'declined'.
  async invoke(ctx, { key, capability, action, args }) { return 'accepted' },
  // Optional. What happened on the module's connections, in order, up to 50 events or 128 KiB of messages a call. Returns reports, as refresh does.
  async message(ctx, events) { return [] },
  // Optional, with a runtime.history offer. One bounded report for one resource, or null when it has none.
  async history(ctx, { key, kind, window, windowName, resolution, maxItems, zone }) { return { unit: '°C', samples: [], coverage: [] } },
  // Optional. One widget's own report, for an input that passes its settings, or null when refresh's report will do.
  async report(ctx, { key, capability, settings }) { return { /* report */ } },
}
```

A catalog resource takes `key`, `label`, `capabilities`, and optionally `icon` (a Material Symbols name), `order` (for pickers), `partOf` and `default`. `partOf` names the key of the device the resource belongs to, such as a NAS's disks or a player's volume, so pickers list parts under their device as they do for Home Assistant (ADR-036, HAK-234). `default: true` marks the resource new widgets start with, for capabilities the extension defines (HAK-665); without one, a new widget takes the only match, and otherwise none.

### Long and changing lists

A connection lists up to 10,000 resources. `ctx.resources` adds to the list in pages and changes single resources, so a module never has to hand Haku everything at once:

```js
async catalog(ctx) {
  // While catalog runs, each upsert adds a page. What catalog returns, if anything, joins them.
  for await (const page of pages) await ctx.resources.upsert(page.map(toResource))
},
async message(ctx, events) {
  // At any other time it changes the resources it names and leaves the rest alone.
  await ctx.resources.upsert(renamed)
  await ctx.resources.retire(['light.gone'])
  // Or, when a lot changed: Haku calls `catalog` again and takes its answer as the new list.
  await ctx.resources.reload()
},
```

Haku saves changes within about a quarter of a second, keeps the newest for each key, skips a resource that stayed the same, and refreshes a new one at once. A change it can't take, such as an unknown capability or one resource too many, throws and changes nothing. The testing kit's `module.resources` is what Haku lists after the changes so far. `module.reloads` counts the times it asked for a new list.

`ctx` is the module's only way out:

- `ctx.fetch(url, { method, headers, body })` returns `{ status, ok, headers, text(), json() }`. Redirects come back as responses; Haku follows them only for a [private link](#private-links). Cookies are kept per origin inside Haku. Haku sends up to 4 requests at once, and the rest wait for their turn, so `Promise.all` over a long list is fine as long as it ends within the call's 15 s. Up to 600 a minute with bursts of 300, 2 MiB and 10 s each.
- `ctx.readCalendar(url, { start, end, zone, maxItems, headers })` reads a calendar file. See [Calendar files](#calendar-files).
- `ctx.readTasks(url)` and `ctx.setTaskDone(url, id, done)` read a task list on a calendar server and tick its tasks. See [Calendar servers](#calendar-servers).
- `ctx.secret(key)` returns a handle. Put it anywhere in a request, and Haku substitutes the value only for that setting's `sendTo` destinations. The value is encoded for where it goes: percent-encoded in a URL or an `application/x-www-form-urlencoded` body, escaped in a JSON body (by its `content-type`), and as typed anywhere else. `ctx.hasSecret(key)` says whether the Owner filled it in, for one they may leave out.
- `ctx.address(key, id)` stands for a private link the Owner saved. See [Private links](#private-links).
- `ctx.keyRejected(reason)` is an error to throw when the service refuses the Owner's API key. See [Signing in with an API key](#signing-in-with-an-api-key).
- `ctx.settings` ([each type in its own shape](../../apps/docs/content/extend/modules/settings.md)), `ctx.household`, `ctx.oauth` (`{ signedIn, renew() }`, or null without a sign-in), `ctx.store` (`get`, `set`, `delete`), `ctx.log(level, message)`, `ctx.now()` and `ctx.time`: `ctx.time.date(at, zone)` is the date somewhere at a time, and `ctx.time.midnight('2026-12-22', zone)` is when a date starts there, as a UTC time. The zone is the household's by default.

`ctx.store` keeps JSON values under keys of 1 to 128 characters. For a saved connection, Haku encrypts each value (AES-256-GCM, with a key derived from the server's primary key) and saves it in the database before the write resolves, so it survives restarts and reconnects. It is deleted when the connection is deleted. A connection test gets an empty store that is thrown away afterwards. Use it for session tokens, cursors and caches, not for history.

### Signing in with an API key

For a service that signs apps in with a key the Owner creates, such as Immich (HAK-540), declare `apiKey` in `connection` beside the settings. In `haku.config.ts` it is `apiKey` next to `settings`. [examples/read-later](../../examples/read-later) is a whole extension that does this.

```json
"connection": {
  "settings": [
    { "key": "address", "label": "Server address", "type": "address" },
    { "key": "apiKey", "label": "API key", "secret": true }
  ],
  "apiKey": { "setting": "apiKey", "create": { "setting": "address", "path": "/settings/api-keys" } }
},
"runtime": {
  "local": [{ "setting": "address", "protocols": ["http", "https"], "purpose": "Counts your saved articles" }],
  "sendTo": { "apiKey": ["local:address"] }
}
```

- `setting` is a secret setting with a `sendTo`. It may be optional (`required: false`) when the extension also has a sign-in, or works without the key: Studio then offers to add one on the Settings tab. The module still gets only a handle, `ctx.secret('apiKey')`.
- `create` is optional: the page where the Owner creates a key. Studio links to it as **Create a key in** your extension's title. Give `{ "url": "https://…" }` for a page on the web, or the address setting and a `path` for a page on the Owner's own server. That link shows once the address is filled in. An address typed without a scheme takes the first of `http` and `https` in that device's `protocols`, as the module's requests do.

In the module, check the key in `catalog`, and throw `ctx.keyRejected(reason)` when the service refuses it:

```ts
if (response.status === 401) throw ctx.keyRejected('The server doesn’t know this key.')
if (response.status === 403) throw ctx.keyRejected('This key is missing the articles.read permission.')
if (!response.ok) throw new Error(`The server answered ${response.status}.`)
```

- `reason` is one sentence the Owner can act on, up to 300 characters. Without one, Studio says the service didn't accept the key.
- While the Owner adds the connection, or replaces the key, Studio shows the reason at the key's field and keeps nothing. If the server can't be reached while replacing, Haku saves the new key and keeps trying.
- When a key stops working later, from any handler, the connection becomes **Invalid credentials** and its page offers **Replace key**. Haku stops the module and doesn't try the same key again until the Owner replaces it, reconnects, or the server restarts. So throw `ctx.keyRejected` only when the key is the problem, and an ordinary error when the service is busy or down.
- `ctx.keyRejected` needs `apiKey` in the manifest. Without it, it is an ordinary error.

Haku takes the values of secret settings out of errors and log lines before keeping them, in case a service repeats a key back.

### Private links

Some services give each person a secret link instead of a key, such as a calendar's private iCal address. Declare an `addresses` setting (HAK-554), and the Owner adds as many as they like:

```json
"connection": { "settings": [{
  "key": "calendars", "label": "Calendars", "type": "addresses", "maxItems": 20,
  "addresses": { "item": "calendar", "guides": [{
    "title": "Google", "field": "Secret address",
    "steps": ["Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings)", "Copy **Secret address in iCal format**"]
  }] }
}] },
"runtime": { "addresses": [{ "setting": "calendars", "purpose": "Reads your calendars" }] }
```

`item` is what one link is. Each guide says where one service keeps it, in up to 6 steps with `**bold**` words and `[links](https://example.com)`. `field` labels the box the link is pasted in, and `note` is a line under it.

- `ctx.settings.calendars` is a list of `{ id, label, host }`. An `id` stays the same when the Owner renames the link or pastes a new one in its place, so use it as the resource's key.
- `ctx.fetch(ctx.address('calendars', id))` asks for the link, and `ctx.readCalendar` takes it too. It must be the whole URL, with nothing added. The module never sees the link, and Haku removes it from errors and logs.
- When a link has moved, Haku follows it, up to 5 times (HAK-614). On the internet it may lead to any public website over `https://`. A link on the home network stays at its host, and nothing on the internet can lead into it.
- Haku stores links encrypted and never sends them back, to Studio either. A change to a link starts the module again; a new name doesn't.
- A link may go anywhere the Owner points it: the internet, over https only, or their own network, over http or https, where the Owner can trust a self-signed certificate on the connection’s page. `webcal://` means https. Haku's own addresses are refused. Studio lists the permission as "Connects to the addresses you enter in Calendars".

#### Calendar servers

A guide with an `account` lets the Owner sign in to a CalDAV server, such as iCloud, Nextcloud or Fastmail, and choose from the calendars on it (HAK-557):

```json
{ "title": "Apple", "steps": ["…"],
  "account": { "server": "https://caldav.icloud.com", "title": "iCloud", "username": "Apple Account email", "password": "App-specific password" },
  "link": { "label": "Use a public link instead", "field": "Calendar link", "steps": ["…"] } }
```

`note` is a line under the password, and `refused` is what to say when the server doesn't take it. With a `server`, the guide asks for the sign-in at once, and `link` is the way around it. Without one, the box takes a link or a server's address, and Studio asks for the sign-in only when Haku finds a calendar server there.

Haku signs in, finds the calendars and reads them itself. Each chosen calendar joins `ctx.settings.calendars` with an `account`, and its own `color` when it has one. Read it with `ctx.readCalendar`, like a link; `ctx.fetch` is refused. A module never sees the account or its password, which goes only to the server the Owner signed in to. When the server stops taking it, `readCalendar` answers with status 401, Studio offers Replace password, and Haku waits 15 minutes before it tries the old one again.

With `"tasks": true` in the `account`, the Owner can also choose task lists (HAK-779). Each joins the setting with `tasks: true`, apart from a calendar at the same address.

- `ctx.readTasks(address)` returns `{ status, ok, items, open }`. `items` and `open` are a `tasks.list.v1` report as they are. Haku first asks whether the list changed, and fetches it only then.
- `ctx.setTaskDone(address, id, done)` returns `{ status, ok }` and needs `runtime.actions`. It changes only what marks the task done, keeps everything else in the file, and never overwrites someone else's change. A repeating task moves to its next date, and `done: false` within a day brings the ticked one back.
- Calendars on the server stay read-only.

#### Checking a link

Export `check` to read a link before it is saved:

```js
export async function check(ctx, { key, id }) {
  const calendar = await ctx.readCalendar(ctx.address(key, id), { start: '2026-12-22', end: '2027-12-22' })
  if (!calendar.ok) throw new Error('This link doesn’t work any more. Copy it again.')
  return { label: calendar.name, detail: `${calendar.events.length} events` }
}
```

It runs in a sandbox of its own, with only the pasted link in `ctx.settings`. `label` is the name Haku saves the link under, and an error it throws is shown to the Owner. The testing kit has `module.check(setting, id)`, and `haku dev --check` tries every link in the settings file, where each is `{ "id": "family", "label": "Family", "url": "…" }`.

#### Checking an address

Export `identify` to say what answers at an `address` setting, for its Test button:

```js
export async function identify(ctx) {
  const response = await ctx.fetch(new URL('/System/Info/Public', base(ctx)))
  const info = response.ok ? await response.json() : null
  return info?.ProductName === 'Jellyfin Server' ? `Jellyfin ${info.Version}` : null
}
```

`base` adds `http://` to an address typed without a scheme. The handler gets the setting's key too, for an extension with several addresses. It runs in a sandbox of its own, with only the typed address in `ctx.settings` and no secret, so ask for something the service tells anyone. A certificate the Owner hasn't trusted yet doesn't stop it. For null, or an answer it can't read, Haku tells the Owner that the service isn't there, that the address forwards elsewhere, or that it answered with a server error. An error the module throws is shown as it is. Without `identify`, Test only says that something answered. The testing kit has `module.identify(setting)`, and `haku dev --check` tries every address in the settings file.

### Signing in with OAuth

For a service that signs people in with OAuth 2, such as Spotify or Google Calendar (HAK-212), declare `oauth` in the `runtime` block and let Haku run the sign-in. The module never sees the Owner's password, the refresh token or the access token.

```json
"connection": {
  "settings": [
    { "key": "clientId", "label": "Spotify client ID", "required": true },
    { "key": "clientSecret", "label": "Spotify client secret", "secret": true, "required": true }
  ]
},
"runtime": {
  "module": { "path": "runtime/module.js", "sha256": "…" },
  "network": [
    { "host": "accounts.spotify.com", "purpose": "Signs you in to Spotify" },
    { "host": "api.spotify.com", "purpose": "What's playing" }
  ],
  "oauth": {
    "provider": "Spotify",
    "authorizeUrl": "https://accounts.spotify.com/authorize",
    "tokenUrl": "https://accounts.spotify.com/api/token",
    "scopes": ["user-read-playback-state", "user-read-currently-playing"],
    "clientId": "clientId",
    "clientSecret": "clientSecret",
    "clientAuth": "basic",
    "sendTo": ["api.spotify.com"],
    "purpose": "Shows what's playing on your account"
  }
}
```

- Each household registers its own app with the provider and enters the client ID (and secret, if the provider needs one) as the connection's settings. Studio shows the redirect URI to register: `https://<your Haku address>/api/v1/integrations/sign-in/callback`, the one callback every provider uses, Home Assistant included (HAK-510).
- `tokenUrl`'s host must be a declared `network` host: Haku calls it through the same request checks as the module. `clientSecret` is a secret setting with no `sendTo`, because only Haku sends it, and only to the token URL. `clientAuth` is `basic` (HTTP Basic, the default) or `body` (in the form). `authorizeParams` adds provider parameters, such as Google's `{ "access_type": "offline", "prompt": "consent" }`, which Google needs to issue a refresh token.
- On the connection's page in Studio, the Owner chooses **Sign in to Spotify**. Haku sends them to the provider with PKCE (S256) and a single-use state that lasts 10 minutes, trades the returned code for tokens, keeps them sealed in the database, and restarts the module. **Revoke** forgets them. A sign-in at an address the Owner types has no Revoke: removing the connection ends it.
- In the module, `ctx.oauth.signedIn` says whether there is a sign-in. Until there is, return an empty catalog: the connection still saves, and the module restarts once the Owner signs in. Put `ctx.secret('oauth')` where the token goes, usually `Authorization: 'Bearer ' + ctx.secret('oauth')`. Haku puts a current access token there, refreshing it shortly before it expires and keeping a rotated refresh token, but only on requests to `oauth.sendTo` hosts. The same goes for WebSocket and MQTT messages, and for a connection's headers and password each time it reconnects.
- When the service refuses a token that hasn't expired, call `await ctx.oauth.renew()` and try once more. Haku also renews a sign-in nothing used for six hours, so a connection that stays open keeps it.
- If the provider revokes the sign-in (`invalid_grant`), Haku forgets it and stops the connection, keeping its resources, and the connection's page asks the Owner to sign in again.
- `revokeUrl` is where Haku ends a sign-in it no longer keeps (RFC 7009): when the Owner signs out, signs in again or removes the connection.
- Google keeps refresh tokens for apps in Testing for only 7 days, so publish the Google app for a sign-in that lasts.
- An update that adds a sign-in, more scopes, a new `sendTo` host or a different authorize, device or token URL asks the Owner again.

#### Signing in at the Owner's own server

A service the Owner runs, such as Home Assistant, has no address you could put in the manifest (HAK-565). Name the `local` setting where they type it in `address`, and give every URL as a path on it:

```json
"local": [{ "setting": "url", "protocols": ["http", "https", "ws", "wss"], "purpose": "Your Home Assistant" }],
"oauth": {
  "provider": "Home Assistant",
  "address": "url",
  "authorizeUrl": "/auth/authorize",
  "tokenUrl": "/auth/token",
  "revokeUrl": "/auth/revoke",
  "clientId": "haku:address",
  "sendTo": ["local:url"],
  "purpose": "Shows and controls your home"
}
```

- `local` must allow `http` or `https` for that setting. An address typed with a path, such as `http://home.lan/ha`, keeps it in front of yours.
- Studio asks for that address when the Owner adds the connection, tests it, and goes to the sign-in page there. The setting's `placeholder` is the example in the empty box. An `apiKey` setting becomes the token the Owner may enter instead of signing in. Neither shows on the Settings tab: they change together under **Edit connection**, so a saved token never goes to a new address.
- `"clientId": "haku:address"` uses Haku's own address as the client ID, for a service that knows apps by their address (IndieAuth) and has nowhere to register one. It has no client secret. Leave it as a setting's key when the Owner registers an app.
- `sendTo` takes `local:<setting>`, so the token may go to that server, in requests and in messages.

#### Device sign-in

For a provider that can't send the Owner back to a local address, or signs in TVs and other devices with a short code, set `"flow": "device"` and give `deviceUrl` (the device authorization endpoint, RFC 8628) instead of `authorizeUrl`. Its host must be a declared `network` host too. Studio shows the code and the provider's address; the Owner enters the code there from any phone or computer, and Haku polls the token URL in the background until they finish, refuse or let the code expire. Nothing is registered as a redirect URI.

#### Sign-in steps in the module

Some services sign devices in with a code but steps of their own, such as Plex's PINs or Jellyfin's Quick Connect (HAK-703). Set `"flow": "module"` with only `provider`, `sendTo` and `purpose`, and export `signIn` from the module:

- `start(ctx)` returns the `code` to show and the `url` to enter it at, and optionally `completeUrl`, `expiresSeconds`, `pollSeconds` and `state`.
- `poll(ctx, state)` returns `'waiting'`, `'denied'`, `'expired'` or `{ token }`.
- `end(ctx)`, if there is one, signs out at the service. `ctx.secret('oauth')` still stands for the token there.

Studio shows the same code dialog. The steps run in a sandbox of their own, which has the connection's settings and its `ctx.store`, so an app ID kept there stays the same. The module sees the token once, as `poll` returns it. Haku then seals it, and every other handler has only `ctx.secret('oauth')`, which goes to `sendTo` and nowhere else.

#### Tokens without a refresh token

A provider may give one lasting token and no refresh token, as GitHub OAuth apps and Plex do. Haku keeps it, and nothing depends on the provider while it works. `ctx.oauth.renew()` has nothing to renew it with, so it ends the sign-in and the connection's page asks the Owner to sign in again: call it only once the service says the token is over. A token that expires and comes without a refresh token is refused at the sign-in.

### What the Owner approved

Haku keeps, for each connection, what the Owner approved for its code (HAK-511): the hosts and local devices, where each secret may go, location precision, the sign-in, controls, events, storage and the repository. Studio lists it under **Access** on the connection's page. It is the union of every release the Owner allowed, so a rollback to code they approved before asks nothing, while an automatic update or a rollback that needs more stops for them. A release can't send a secret setting the Owner already entered to a new destination, even with their allowance: declare a new setting instead, which the Owner fills in knowingly. API keys and bearer tokens need no sign-in flow: they are secret settings with `sendTo`, and the module only holds handles to them.

### Pictures

A widget can show pictures the provider has, such as album covers, posters and avatars. Mark the field in your capability with `format: 'picture'`, and report a URL in it:

```ts
const shelf = { name: 'example.films.shelf.v1', actions: {}, report: { type: 'object', required: ['items'], properties: {
  items: { type: 'array', maxItems: 20, items: { type: 'object', required: ['title', 'poster'], properties: {
    title: { type: 'string', maxLength: 80 },
    poster: { type: 'string', maxLength: 300, format: 'picture', nullable: true },
  } } },
} } }
// In the widget
image(item.poster, icon('movie'), 'Poster')
```

A picture field may sit anywhere in a report, lists and maps included. `media.playback.v1`'s `artwork` is one (HAK-210). An image, an artwork surface and a shader's `image` colours draw only picture fields; validation refuses any other text with `PICTURE_FIELD`.

- **Displays never load the URL.** They get a path on the Haku server, or null when the picture can't be served, and Haku fetches it when a display asks. An image without a picture draws its fallback.
- **The module's network rules apply.** The host must be a declared `network` host or a `local` device, and a secret handle in the URL, such as `?api_key=${ctx.secret('apiKey')}`, is filled in only where that setting may go. Headers can't be sent with a picture.
- **Pictures on any website.** Some services, such as news feeds, keep pictures on hosts you can't list. Declare `"pictures": { "purpose": "Shows the pictures in your feeds" }` in `runtime`, and a picture may be on any public website over `https://` (HAK-614). The Owner approves it. Haku sends no headers, cookies or secrets there, follows up to 5 redirects, and never uses it to reach a private address. `ctx.fetch` still reaches only what you declared. A picture's address can hold anything the module knows, so declare this only when the hosts really can't be listed.
- **Pictures don't use the module's rate limit.** Haku fetches four at a time for each connection, and the rest wait their turn.
- **Size.** Haku accepts an answer of up to 10 MB with status 200 and an `image/` type, or one that doesn't say what it is. It re-encodes the picture as WebP of at most 512 pixels a side and keeps it for an hour after its last use. Ask the provider for a small version when it has one.
- **Report a new URL when the picture changes.** Only pictures in the current report load.

The bytes never pass through the sandbox. In previews, `demo.picture.1` to `demo.picture.8` and `demo.cover` name sample pictures, which are photos of Japan and an abstract cover; a preview Haku makes from the schema uses them.

### History from the provider

A chart needs history the provider already keeps, such as a Prometheus range query, Beszel's stats or Uptime Kuma's response times (HAK-211). Declare what the module can serve in `runtime.history`, one offer per report kind:

```json
"history": [
  { "kind": "sample", "windows": ["6h", "24h"], "resolutions": ["raw"], "maxItems": 288 },
  { "kind": "envelope", "windows": ["7d"], "resolutions": ["hour"], "maxItems": 64 }
]
```

The kinds and their payloads are the bounded history reports of the widget SDK ([Widget Framework doc 16](https://linear.app/haku-displays/document/16-bounded-history-and-coverage-hak-176-ea88b9a98f92), `packages/contracts/src/widgets/history.ts`): `sample` (`samples` of `{ at, value }`, null for a break), `envelope` (`buckets` with `first`, `last`, `min`, `max`, `count` and an optional `mean`), `delta` (`buckets` with `delta`, `partial` and `reset`) and `state` (`intervals` of open, closed or unknown). `maxItems` is at most the kind's cap: 400 samples, 64 envelope buckets, 168 delta buckets or 200 state intervals.

A widget asks for a profile: a kind, a window (`6h`, `24h` and `7d` end now; `localDay` is the household's day, 23 or 25 hours across a DST change), a resolution and a number of items. Haku negotiates it against the offer before the module runs, so `history` only sees requests it promised to serve, and refuses the rest with `HISTORY_KIND`, `HISTORY_WINDOW`, `HISTORY_RESOLUTION` or `HISTORY_CAP`. The handler gets the key, the profile, the window as UTC instants and the zone, and returns:

- `unit`, and the kind's list: `samples`, `buckets` or `intervals`, inside the window and no more than `maxItems`. Return fewer by asking the provider for coarser data, never by cutting the list.
- `coverage`: the spans the provider actually answered for, and `gaps` with a reason (`outage`, `truncated`, `unknown` or `reset`). Time up to `asOf` that is neither becomes an unknown gap, so leaving coverage out claims nothing.
- Optionally `metric` (the key by default), `asOf` (the time the data runs to; now by default) and `freshUntil` (`asOf` plus `refreshSeconds` by default).

Haku sets the kind, window, zone, resolution, `maxItems`, `generatedAt` and `revision` itself, derives the summary (latest, low, high, known total), and checks the report against the contract: bad instants, reversed or overlapping spans, items outside the window, a future `asOf` or too many items refuse the whole report, and the refusal shows in the connection's status log. Return null for a resource without history.

Reports are cached per resource and profile until their `freshUntil`, and every reader shares one call. When a later call fails, readers keep the last good report, which already reads as stale. Displays read history at `/api/v1/runtime/resource-history/{resourceId}` for resources their published revision binds, Studio at `/api/v1/spaces/{spaceId}/resource-history/{resourceId}` and `/api/v1/owner/resource-history/{resourceId}`, each with `kind`, `window`, `resolution` and `maxItems` in the query. Try a module's history with `haku dev --history sample:6h:raw:72`.

### A report for one widget

`refresh` reports one value per resource and capability, for every widget. An input with `settings` (HAK-723) names settings of its widget that the module needs, such as the filters of a list longer than a report holds. Haku then calls `report` with the key, the capability and those settings by name, the defaults included, and checks the value against the capability's schema. Up to 16 settings of kind text, number, toggle, choice or list, 4,096 characters as JSON; not with `multiple`, history or a calendar range, and not in a complication.

The answer follows the resource. It shows as stale or unavailable when the resource does, controls act on the resource with the grants it has, and its pictures load like the resource's own. Null, or a module without the handler, shows what `refresh` reported. A wrong or failed answer shows in the connection's status log, and widgets keep the last good one, faded.

Readers with the same settings share an answer for 30 seconds or until the resource reports again. A display asks once a minute and after each new report. Displays read it at `/api/v1/runtime/resource-report/{resourceId}` for resources their published revision binds, and Studio at `/api/v1/spaces/{spaceId}/resource-report/{resourceId}`, with `capability` and `settings` in the query. Try it with `haku dev --report '<capability>:{"sort":"title"}'`, or `module.report(key, capability, settings)` in the testing kit.

### Photos

A photo service, such as Immich, can offer its photos to Haku (HAK-542). Declare which kinds of pick it understands, in its own words, and whether it can search:

```json
"photos": { "picks": ["album", "favourites", "photo"], "search": true }
```

A **pick** is one thing to show: `{ "kind": "album", "id": "…" }`, or a kind alone when there is only one, such as favourites. `photo` is a single chosen photo. Haku keeps picks and gives them back; it never reads meaning into them. The module can't tell a background from a widget.

```ts
export const { catalog, refresh, browse, search, resolve } = defineRuntimeModule<Settings>({
  // Checks the key. A photo source with nothing else to report lists no resources.
  async catalog(ctx) { await checkKey(ctx); return [] },
  refresh: () => [],
  // What the Owner can pick. path is null for the top, or a path a collection gave.
  async browse(ctx, { path, cursor }) {
    return {
      collections: [{ kind: 'album', id: 'a1', label: 'Holidays', count: 240, thumbnail, path: 'album/a1', group: 'Albums' }],
      photos: [], next: null,
    }
  },
  // Optional, with "search": true.
  async search(ctx, { query, cursor }) { return { photos: [{ id: 'p1', image: thumbnail, takenAt: '2025-07-02T10:00:00' }], next: null } },
  // Every photo the picks hold now, a page at a time.
  async resolve(ctx, { picks, cursor }) {
    return {
      photos: [{ id: 'p1', width: 4032, height: 3024, takenAt: '2025-07-02T10:00:00Z', place: 'Kyoto', focus: { x: 0.4, y: 0.3 },
        image: { url: `${server}/api/assets/p1/thumbnail?size=preview`, headers: { 'x-api-key': ctx.secret('apiKey') } } }],
      missing: [], next: null,
    }
  },
})
```

- `next` is any text that finds the next page. Haku passes it back as `cursor`, and `null` ends the list. `browse` and `search` give up to 200 collections and 200 photos a page.
- `today` in `browse` and `resolve` is the household's date, such as `2026-12-22`, for photos that change by the day.
- Give a collection a `path` so people can look inside it and choose single photos. `browse` gets that path and answers with `photos`, whose `takenAt` puts them under their day.
- `resolve` can hold up to 5,000 photos in all. Give about 250 to 500 a page, because one answer is at most 256 KiB. If a page fails, Haku keeps nothing from that round, so a busy service never shrinks an album.
- List a pick that no longer exists, such as a deleted album, in `missing`. Don't throw for it.
- `width` and `height` are the photo's size as shown, after any rotation. Haku crops photos to fill, around `focus` or the centre.
- Images are references, never bytes. An image is a URL, or `{ url, headers }` for a service that takes its key in a header. Haku fetches it under the module's network rules, four at a time and up to 25 MB each. The rest wait their turn, and none count towards the module's 600 requests a minute. `ctx.secret` works in both, and the reference keeps working after a restart.
- Haku leaves out an item with a wrong shape and says so in the connection's log. The testing kit's `module.photos` throws instead, and `haku dev --photos ''` tries the real service.

- Haku asks `resolve` when a Photos background is saved or a page with a Photos widget is published, then every hour for collections, and again after the connection's settings or your extension's version change. A photo keeps its place in the cache as long as its `id`, `width` and `height` stay the same, so a link that expires is fine.
- Studio's preview also asks `resolve`, one pick at a time and for the first page only, so put photos worth showing first and mark a pick that no longer exists as missing.
- When a release stops declaring a kind of pick a display shows, those photos stop updating. Studio warns before the update, and an automatic update waits for the Owner. Keep understanding old kinds.

The server keeps photo lists and serves the photos ([Backgrounds](../architecture/visual-system.md)).

### Calendars

A resource with `calendar.events.v1` is a calendar. `refresh` reports what comes next: up to 40 events in the next 7 days, earliest first. Calendar widgets also show months, past days and next year. To fill those, declare `"calendar": true` in `runtime` and export `calendar`:

```js
export async function calendar(ctx, { key, start, end, zone, maxItems }) {
  return ctx.readCalendar(address(ctx, key), { start, end, zone, maxItems })
}
```

- `start` and `end` are dates in `zone`, the end exclusive, at most 160 days apart. `maxItems` is at most 80.
- Return `{ events, truncated }` with the event shape of [Calendar files](#calendar-files); `id` and `location` are optional. Haku leaves out events on other dates and keeps the earliest `maxItems`.
- Return null, or an answer with `ok: false`, when the calendar can't be read now. Widgets then keep the last good events.
- An event whose times make no sense refuses the whole answer, and the connection's log says which one.
- Haku asks once for a resource and its dates, and shares the answer with every display for five minutes.
- Without `calendar`, widgets show only the events `refresh` reported.

The testing kit has `module.calendar(key, start, end)`, and `haku dev --calendar 2026-12-01:2027-01-01` tries the real service.

### Calendar files

`ctx.readCalendar` fetches an iCalendar (`.ics`) file and returns its events on some dates. Haku reads the file outside the sandbox, because a real calendar takes far more work than a handler's CPU budget. The same request rules apply as for `ctx.fetch`, and `ctx.secret` works in the address and the headers.

```js
const { ok, status, name, events } = await ctx.readCalendar(ctx.secret('address'), { start: '2026-12-22', end: '2026-12-29' })
```

- `start` and `end` are dates, meaning midnight in `zone`, or times with an offset. The end is exclusive and at most 400 days after the start. `zone` is the household's by default.
- An event is `{ id, title, start, end, allDay, location }`, earliest first. `start` and `end` are UTC times, as `calendar.events.v1` takes them. An all-day event also has `startDate` and `endDate`, with the end exclusive.
- A repeating event comes once for each date, with changed, moved and cancelled dates applied. `id` stays the same for the same event and date.
- Up to `maxItems` events, 500 by default and at most. `truncated` says there were more.
- An answer other than success has `ok: false` and no events. An answer that isn't a calendar throws.
- Files are up to 10 MiB. Haku keeps one for two minutes, so asking for other dates costs no second download.

### Connections and exchanges

For devices that push updates or speak their own protocol (HAK-208, HAK-209), Haku holds the socket and the module sees messages:

- `ctx.connections.open(name, url, { headers, protocols, subscribe, username, password })` opens a `ws`, `wss`, `mqtt` or `mqtts` connection to a declared device. Haku keeps it open and reconnects with backoff (1 s to 60 s), resubscribing MQTT topics. Up to 4 connections a module.
- `ctx.connections.request(name, message, { list, fields, timeoutMs })` sends a JSON object over a WebSocket and waits for the message that carries its `id` back, up to 10 s. Haku sets the `id`, counting up from 1. It returns `{ id, answer, total, skipped, pages }`. Other messages, and later ones with the same `id`, go to `message` as usual. Up to 16 requests can wait at once.
- `ctx.connections.send(name, data)` sends a WebSocket message. `ctx.connections.publish(name, topic, data, { retain })` publishes at QoS 0 on a declared topic, and `ctx.connections.subscribe(name, topics)` adds declared topic filters. `ctx.connections.close(name)` closes one.
- `ctx.exchange(url, data, { until, maxBytes, timeoutMs, binary })` sends to a `tcp://` or `udp://` device and returns `{ data, complete }`. TCP reads until the `until` text, the device closes, `maxBytes` (64 KiB by default, at most 1 MiB) or the time limit; UDP returns the first datagram. This covers NUT on port 3493 or an SNMP read on port 161.

For an answer with a long list, open the connection with `answerBytes` (up to 32 MiB) and name the list. Haku reads the answer outside the sandbox and hands over pages of up to 250 items or 256 KiB, with only the fields you ask for:

```ts
await ctx.connections.open('hub', ctx.settings.hub, { answerBytes: 32 * 1024 * 1024 })
const got = await ctx.connections.request('hub', { type: 'get_items' }, { list: 'result', fields: ['id', 'name'] })
for await (const page of got.pages()) for (const item of page) add(item)
```

`answer` is the message with that list empty, so an error the service sends is there to read. Each page is read once, and within 30 seconds of the one before. A name on the way to the list may have dots in it, such as `result.sensor.power`. An answer without a named list is at most 256 KiB.

Data is a string or bytes (`Uint8Array`). Secret handles are replaced in text data, headers, and MQTT usernames and passwords, under the same `sendTo` rules; put a secret in text, because Haku can't rewrite a binary message without breaking its lengths. Each open, request, send, publish and exchange counts against the request rate. Messages from a device are at most 256 KiB, and a larger one closes the connection. A service that pushes a large list the module can do without, such as Uptime Kuma's, needn't lose its connection over it: open it with `skipLarge: true`, and Haku leaves out a message of up to 16 MiB and sends a `skipped` event in its place (HAK-630). Messages arrive at `message(ctx, events)` as `{ connection, type, topic?, data?, reason? }` with `type` one of `open`, `message`, `closed` (with the reason; Haku is reconnecting) or `dropped` (how many messages Haku dropped because the module fell behind; it keeps up to 500, or more for [live values](#live-values)). A `wss` or `mqtts` device with a self-signed certificate needs its fingerprint trusted, and Haku checks it before sending anything, the same as for `https`.

### Live values

With `runtime.live`, the module follows its service over a WebSocket or MQTT connection and reports changes from `message`. Haku then doesn't call `refresh` on a timer:

- Values stay fresh while every connection the module opened is up, however long nothing changes. They turn stale as soon as one drops.
- `message` gets what arrives as soon as `catalog` has returned, also while a `refresh` runs. So the first `refresh` may wait for what the service says after signing in, within its 15 seconds.
- When it is back, `message` gets `open`, where the module signs in and subscribes again. Haku then calls `refresh` for every resource. A value is fresh again once it is reported, so answer from what the service said since the connection opened, and throw while it isn't ready. Haku tries again after 1, 2, 4 and 8 seconds.
- Up to 20,000 messages (16 MiB) wait while the module is busy. Past that Haku drops all of them, waits half a second for the rush to pass, and sends one `dropped` event followed by `refresh` for every resource. Forget what you know on `dropped`, as on `closed`, and ask the service again.
- Haku also calls `refresh` for one resource when a command's outcome is unknown.
- Give a resource `timed: true` when the service doesn't push its value, such as a calendar's events. Haku then also reads it with `refresh` every `refreshSeconds`, while it is in use.
- When the service's own list may have changed, such as after a reconnect, call `ctx.resources.reload()` in `message`. Haku lists everything again first and then asks for the values. A `catalog` that throws is tried again, and nothing retires meanwhile. Lists come at most every 10 seconds, however often you ask, except in `invoke`: what a tap changed is listed and read at once.
- Haku pings a WebSocket every 30 seconds and closes one that stays silent for two pings. After a minute away, the integration shows as offline and starts over.

A service with thousands of resources sends a lot that no display shows. With `live: 'used'`, Haku says which ones are in use, and the module asks its service for only those:

```js
async follow(ctx, keys) {
  // Every key in use now, not only the new ones: subscribe to these and drop the rest.
  await resubscribe(ctx, keys)
},
```

- A resource is in use when a published widget shows it, or an event on a display names it. While Studio shows a Space's values, as its editor does, everything the Owner turned on is in use, until a minute after Studio is closed.
- `follow` runs before the first `refresh`, within about a tenth of a second of a change, and again when a connection is back. Then `refresh` is called for the resources that came into use, or for all of them after a reconnect. When `follow` throws, Haku tries again like a failed `refresh`.
- Haku drops reports of resources that aren't in use, so a value it no longer follows never shows as current. They still count as ready on the integration's page.
- `follow` has 2 s of CPU. The testing kit's `module.follow(keys)` calls it and returns the reports.

Limits per call: 2 s of CPU for `catalog`, `follow`, `history`, `report`, `browse` and `search`, 5 s for each page of `resolve`, 250 ms for `refresh`, `invoke` and `message`, 15 s of wall time, and a 256 KiB result. The engine has a 48 MB memory cap and a 192 KB stack. Results pass the same checks as any provider's: catalog limits, capability report schemas, and staleness. After 5 failed refreshes in a row, the connection goes offline and Haku retries it with backoff.

## Events

A module can tell the displays that something happened, such as music starting on one of its players (Extension Runtime doc 11, HAK-264). Declare each kind in `runtime.events`, then raise it about one of your catalog keys:

```js
const id = await ctx.events.raise('media.playing', { key: 'kitchen' })
// later
await ctx.events.resolve(id)
```

- `kind` is a host event kind from `displayEventKinds` (today `media.playing`, `calendar.starting` and the safety kind `safety.smoke`). A module can't invent kinds. Urgency belongs to the kind: only safety kinds are critical, and declaring one asks the Owner for "Can interrupt every display for alarms" at install. A new kind in an update is a permission widening.
- `suggests` (`cover`, `rotate` or `none`) is where each display starts; the household chooses per display. `ends` is `resolve` (the default), `timeout` with `timeoutMs` (5 s to 10 min), or `action` (only a person closes it, so `resolve` is refused).
- Raising again with the same `dedupe` (default `kind:key`) while the event is live refreshes it and returns the same id.
- Bounds: 10 raises a minute, 4 live events, and a payload of at most 2 KiB of JSON. A refusal throws in the module with the reason.

What a display then does is the household's choice: the integration's reaction per kind caps every display's, a display reacts only to resources in its own Space except for safety kinds, and only the Owner can turn a safety kind off. See [covers](widgets/covers.md#events). `haku dev` prints each raise.

## Logs and status

`ctx.log(level, message)` writes a line (`debug`, `info`, `warn` or `error`, up to 500 characters). Haku keeps the last 50 lines in memory, with its own errors from failed calls, and shows them to the Owner on the connection's page. The page also counts calls, failures, calls that hit a time or size limit, requests, refused requests by host, bytes received, open connections, dropped messages and the runner's memory. The Owner-only `GET /api/v1/integrations/{id}/runtime` returns the same, or `{ "running": false }` when the module isn't running. Secrets never appear in it: the module only ever holds handles.

While a connection is offline, because `catalog` failed or five refreshes in a row did, its page shows the last error's message, up to 300 characters. Write it as one sentence the Owner can act on.

## Web-standard globals

So ordinary npm clients and copied snippets run unchanged, the sandbox also has these globals (HAK-217). They are plain JavaScript over `ctx` and open no other way out: `fetch` goes through the same request checker, so a secret handle in its URL, headers or body follows the same `sendTo` rules.

- `fetch`, `Request`, `Response`, `Headers`, `AbortController`, `AbortSignal`. Bodies are text, JSON, `URLSearchParams` or bytes. Streams, `Blob` bodies and `FormData` bodies are refused.
- `URL`, `URLSearchParams`, `TextEncoder`, `TextDecoder` (UTF-8), `atob`, `btoa`, `structuredClone`, `queueMicrotask`.
- `crypto.randomUUID`, `crypto.getRandomValues`, and `crypto.subtle` `digest` (SHA-1 and SHA-2) and HMAC `importKey`, `sign` and `verify`.
- `setTimeout` and `clearTimeout`. A timer belongs to the call that set it and is dropped when the call ends, so it can't outlive the 15 s wall-clock budget. There is no `setInterval`: Haku decides when the module runs.
- `Intl`, and the locale methods of `Date`, `Number` and `String`, such as `toLocaleDateString` and `localeCompare` (HAK-626). Haku answers them outside the sandbox's engine, which has none. Without a locale they use American English, and without a time zone the household's. The other methods of `Date`, such as `getHours`, use the server's clock, so take dates apart with `ctx.time` or `Intl`. To sort thousands of items by an id, compare with `<`: a comparison by locale takes several microseconds, and `refresh` has 250 ms.
- `console.debug`, `log`, `info`, `warn` and `error`, which write to the extension's log as `ctx.log` does.

TypeScript knows these globals from `"types": ["haku-sdk/sandbox"]` in the `tsconfig.json` of the module's folder, with `"lib": ["ES2023"]` and no `DOM` ([getting started](../../apps/docs/content/extend/make-an-extension.md#1-start-the-project)). Anything else, such as `DOMParser`, is then an error.

`WebSocket` and an MQTT client come with host-managed connections (HAK-208).
