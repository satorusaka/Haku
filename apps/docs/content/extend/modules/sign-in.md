---
title: Sign-in
description: API keys, OAuth, and private links.
---

## API keys

For a service that gives each person a key, name the secret setting that holds it, and the page that creates one:

```ts
settings: [
  { key: 'address', label: 'Server address', type: 'address' },
  { key: 'apiKey', label: 'API key', secret: true },
],
apiKey: { setting: 'apiKey', create: { setting: 'address', path: '/settings/api-keys' } },
```

Studio links to that page. For one on the web, use `create: { url: 'https://example.com/keys' }`.

When most of your extension works without a key, give the setting `required: false`. The Owner can add the key later in the connection's settings. `ctx.hasSecret('apiKey')` says whether there is one.

Check the key in `catalog`, so a wrong one shows in the form:

```ts
if (response.status === 401) throw ctx.keyRejected('The server doesn’t know this key.')
if (response.status === 403) throw ctx.keyRejected('This key is missing the articles.read permission.')
if (!response.ok) throw new Error(`The server answered ${response.status}.`)
```

`ctx.keyRejected` stops the connection until the Owner replaces the key, so throw an ordinary error when the service is only down. [examples/read-later](../../../../../examples/read-later) is a whole extension with a key.

## OAuth

Haku signs the Owner in, keeps the tokens and renews them. The module only sends a stand-in:

```ts
settings: [
  { key: 'clientId', label: 'Client ID' },
  { key: 'clientSecret', label: 'Client secret', secret: true },
],
runtime: {
  module: 'src/module.ts',
  network: [
    { host: 'accounts.spotify.com', purpose: 'Signs you in to Spotify' },
    { host: 'api.spotify.com', purpose: 'What’s playing' },
  ],
  oauth: {
    provider: 'Spotify',
    authorizeUrl: 'https://accounts.spotify.com/authorize',
    tokenUrl: 'https://accounts.spotify.com/api/token',
    scopes: ['user-read-playback-state'],
    clientId: 'clientId',
    clientSecret: 'clientSecret',
    sendTo: ['api.spotify.com'],
    purpose: 'Shows what’s playing on your account',
  },
},
```

```ts
if (!ctx.oauth?.signedIn) return []
await ctx.fetch(url, { headers: { Authorization: `Bearer ${ctx.secret('oauth')}` } })
```

Each household registers its own app with the service. Studio shows the redirect address to enter there.

- Return an empty catalog until `ctx.oauth.signedIn`. The module restarts after the sign-in.
- When the service refuses a token early, call `await ctx.oauth.renew()` and try once more.
- `clientAuth: 'body'` is for a service that wants the client ID and secret in the form. The default is HTTP Basic.
- Google needs `authorizeParams: { access_type: 'offline', prompt: 'consent' }`, and ends sign-ins after 7 days while its app is in Testing.

### With a code

For a service that signs in TVs, set `flow: 'device'` and give `deviceUrl` in place of `authorizeUrl`. Studio shows the code to enter on the service's site.

### With your own steps

Plex, Jellyfin and others have a code sign-in of their own. Set `flow: 'module'` and write the steps in the module. Haku shows the code, asks until the Owner approved it, and keeps the token. This is Plex's:

```ts
network: [{ host: 'plex.tv', purpose: 'Signs you in to Plex' }],
local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Reads your library' }],
oauth: {
  provider: 'Plex',
  flow: 'module',
  sendTo: ['plex.tv', 'local:address'],
  purpose: 'Reads your Plex',
},
```

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeContext } from 'haku-sdk/runtime'

/** Plex knows an app by an ID the app makes up. */
async function plex(ctx: RuntimeContext, path: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  let id = await ctx.store.get<string>('clientId')
  if (!id) await ctx.store.set('clientId', id = crypto.randomUUID())
  return ctx.fetch(`https://plex.tv/api/v2${path}`, {
    ...init, headers: { ...init.headers, accept: 'application/json', 'x-plex-product': 'Haku', 'x-plex-client-identifier': id },
  })
}

export const { catalog, refresh, signIn } = defineRuntimeModule({
  signIn: {
    async start(ctx) {
      const pin = await (await plex(ctx, '/pins', { method: 'POST' })).json<{ id: number; code: string; expiresIn: number }>()
      return { code: pin.code, url: 'https://plex.tv/link', expiresSeconds: pin.expiresIn, state: pin.id }
    },
    async poll(ctx, id) {
      const response = await plex(ctx, `/pins/${id}`)
      if (response.status === 404) return 'expired'
      const { authToken } = await response.json<{ authToken: string | null }>()
      return authToken ? { token: authToken } : 'waiting'
    },
    async end(ctx) {
      await plex(ctx, '/users/signout', { method: 'DELETE', headers: { 'x-plex-token': ctx.secret('oauth') } })
    },
  },
  catalog: ctx => ctx.oauth?.signedIn ? [{ key: 'server', label: 'Plex', capabilities: ['sensor.number.v1'] }] : [],
  refresh: () => [],
})
```

- `poll` is the only place the module sees the token. Return it and don't keep it: everywhere else, send `ctx.secret('oauth')`.
- `end` is optional. It runs after the Owner signs out or removes the connection.
- These steps run apart from the other handlers, and share only the settings and `ctx.store` with them.

### Tokens that last

Some services give one token without an end, such as Plex and GitHub OAuth apps. Haku keeps it until the service refuses it. When that happens, `ctx.oauth.renew()` ends the sign-in, and Studio asks the Owner to sign in again. Call it only when you know the token is over, not when the service is down.

### On the Owner's own server

Name the setting with the server's address, and give every URL as a path on it:

```ts
local: [{ setting: 'url', protocols: ['http', 'https'], purpose: 'Your Home Assistant' }],
oauth: {
  provider: 'Home Assistant',
  address: 'url',
  authorizeUrl: '/auth/authorize',
  tokenUrl: '/auth/token',
  clientId: 'haku:address',
  sendTo: ['local:url'],
  purpose: 'Shows and controls your home',
},
```

`haku:address` is for a service that knows apps by their address. Where the Owner registers an app, name the setting with its client ID.

## Private links

Some services give each person a secret link, such as a calendar's private address. An `addresses` setting collects them:

```ts
settings: [{
  key: 'calendars', label: 'Calendars', type: 'addresses', maxItems: 20,
  addresses: { item: 'calendar', guides: [{
    title: 'Google', field: 'Secret address',
    steps: ['Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings)', 'Copy **Secret address in iCal format**'],
  }] },
}],
runtime: {
  module: 'src/module.ts',
  addresses: [{ setting: 'calendars', purpose: 'Reads your calendars' }],
},
```

The module gets each link's `id`, `label` and `host`, never the link. `ctx.address` stands for it, and must be the whole URL:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeSettingAddress } from 'haku-sdk/runtime'

export const { catalog, refresh, check } = defineRuntimeModule<{ feeds: RuntimeSettingAddress[] }>({
  // Runs when the Owner pastes a link, before it is saved.
  async check(ctx, { key, id }) {
    const response = await ctx.fetch(ctx.address(key, id))
    if (!response.ok) throw new Error('This link doesn’t work any more. Copy it again.')
    return { label: (await response.json<{ title: string }>()).title }
  },
  catalog: ctx => ctx.settings.feeds.map(({ id, label }) => ({ key: id, label, capabilities: ['sensor.number.v1'] })),
  refresh: async (ctx, keys) => Promise.all(keys.map(async key => {
    const { items } = await (await ctx.fetch(ctx.address('feeds', key))).json<{ items: unknown[] }>()
    return { key, capability: 'sensor.number.v1', value: { value: items.length, digits: 0 } }
  })),
})
```

The `id` stays the same when the Owner renames or replaces a link, so use it as the resource's key. Haku follows a link that has moved.

For calendars, a guide can also sign in to a CalDAV server. [Calendar links](../../../../../extensions/calendar-links/haku.config.ts), which comes with Haku, does that for iCloud, Nextcloud and others.
