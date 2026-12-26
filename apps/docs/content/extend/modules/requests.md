---
title: Requests
description: Hosts on the internet, devices at home, and secrets.
---

`ctx.fetch` reaches only what `runtime` declares. Each entry says what it is for, and the Owner reads that before installing.

## Hosts on the internet

```ts
network: [{ host: 'api.example.com', purpose: 'Bus arrival times' }],
```

Name each host in full, up to 32. Requests go over `https` on port 443. A redirect comes back as the answer, so follow it yourself if its host is declared.

## Devices at home

You can't know the address of someone's server, so ask for it in an `address` setting and name that setting:

```ts
settings: [{ key: 'address', label: 'NAS address', type: 'address', placeholder: 'https://192.168.1.20:5001' }],
runtime: {
  module: 'src/module.ts',
  local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Reads your NAS’s status' }],
},
```

The module may then reach that host, on the port the Owner typed. For another port on the same device, add `ports: [3493]`. The protocols are `http`, `https`, `ws`, `wss`, `mqtt`, `mqtts`, `tcp` and `udp`.

An Owner may type `nas.local:5001` without `https://`. Handle both:

```ts
const base = ctx => ctx.settings.address.includes('://') ? ctx.settings.address : `http://${ctx.settings.address}`
```

- `localhost` and Haku's own addresses are refused.
- When a device has a self-signed certificate, the request fails until the Owner trusts it on the connection's page.

### The Test button

An `address` setting has a Test button. Export `identify` so it can tell your service from anything else that answers:

```ts
async identify(ctx) {
  const response = await ctx.fetch(new URL('/api/about', base(ctx)))
  const about = response.ok ? await response.json<{ app: string; version: string }>() : null
  return about?.app === 'my-nas' ? `My NAS ${about.version}` : null
},
```

The Owner reads “Haku reached My NAS 7.2 at nas.local:5001.” For null, Haku says that your service isn't there, or that the address forwards elsewhere. Throw an error to say something else, such as a version that is too old.

It runs before the Owner saves: `ctx.settings` has only the address, and there are no secrets. Ask for something the service tells anyone, such as its version.

## Secrets

The module never sees a secret. `ctx.secret` gives a stand-in, and Haku puts the real value in as the request leaves:

```ts
await ctx.fetch(url, { headers: { Authorization: `Bearer ${ctx.secret('token')}` } })
```

`sendTo` says where each one may go. Anywhere else the request is refused.

```ts
settings: [{ key: 'token', label: 'Access token', secret: true }],
runtime: {
  module: 'src/module.ts',
  network: [{ host: 'api.example.com', purpose: 'Your saved articles' }],
  sendTo: { token: ['api.example.com'] },
},
```

For a device, write `local:` and its setting, such as `['local:address']`. A stand-in works in the URL, the headers and a text body. Haku encodes the value for a URL, a form (`URLSearchParams`) or JSON, going by the body's `content-type`, so a password with `&` or `"` arrives as typed. `ctx.hasSecret('token')` says whether the Owner filled in one they may leave out.

If the service signs people in with that key, declare [`apiKey`](sign-in.md#api-keys) too.

## The household's location

```ts
location: { precision: 'coarse', purpose: 'Weather for your area' },
```

`coarse` is rounded to about a kilometre. The Owner can switch `precise` to approximate. `ctx.household` is null until the household has a location.

## The global `fetch`

npm clients that call `fetch` work as they are: it goes through the same checks. Streams, `Blob` and `FormData` can't be sent.
