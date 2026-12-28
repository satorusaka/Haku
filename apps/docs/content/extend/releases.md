---
title: Publish and update
description: Releases, versions, and what makes an update wait.
---

```sh
npx haku build
npx haku verify
```

Commit `haku-extension.json` and `release/`, push, and publish a GitHub release tagged `v` and the version, such as `v1.2.0`. A tag alone isn't enough. The repository must be public.

People add your repository in Studio, under **Extensions › Sources**.

- They read the release's text before they update. Headings, paragraphs and lists show, as plain text.
- **Setup guide** in Studio opens the `## Set it up` heading of your README. Say there where to find the key or address you ask for.
- A published tag is permanent. If you move it, updates stop until the Owner looks.

## Check it on every push

`.github/workflows/verify.yml`:

```yaml
name: Verify
on: [push, pull_request]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - run: npx tsc && npx tsc -p src && node --test
      - run: npx haku verify
```

## Versions

Raise `version` for each release, and also the version of each widget and complication you changed.

By default Haku installs a patch release, such as 1.2.0 to 1.2.1, on its own: at night, a day or more after it finds it. These wait for the Owner:

- a new minor or major version
- a permission it didn't have, such as a new host
- a new required setting, or one removed or of another type
- an extension from outside the official catalog, unless the Owner turns automatic updates on for it

When a Haku update leaves an extension with widgets it can't draw, Haku installs a patch release that works right away, without waiting for the night. The rest of the list above still waits.

If an automatic update breaks the connections, Haku goes back to the version before. What the module stored goes back too, unless both releases have the same `storageVersion` in `runtime`. Raise that number when older code can't read what you store.

Keep the sizes and inputs people may have placed. Without them, a display stays on the old version, or Studio asks before the update removes those widgets. A complication that goes leaves its place on the page empty.

## The oldest Haku

```ts
haku: '0.2.0',
```

An older Haku won't install the release, and offers an earlier one that works. `haku build` says when something you use needs a newer Haku than this.

## Icon and credit

`icon` is a [Material Symbols](https://fonts.google.com/icons) name. For your own, set `iconFile` to a 512×512 PNG of up to 256 KB. Fill the whole square, or keep a logo about 36 pixels from the edges on a transparent background.

When a service asks to be credited, add `credit: { label: 'Open-Meteo', url: 'https://open-meteo.com' }`.

## Show it to everyone

[List it in the community catalog](community-catalog.md), and it shows under **Discover**.

## Previews of the SDK

A new `haku-sdk` comes out with the Haku it needs. To try it earlier, install the preview:

```sh
npm install --save-dev haku-sdk@next
```

What is new in it may need a Haku that isn't released. Publish your extension once that Haku is out.
