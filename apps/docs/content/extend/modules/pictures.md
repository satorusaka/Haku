---
title: Pictures and photos
description: Covers and posters in a widget, and photos for backgrounds.
---

## Pictures

To show a cover, a poster or an avatar, report its URL. Mark the field with `format: 'picture'` in [your capability](capabilities.md), and draw it with `image`:

```ts
poster: { type: 'string', maxLength: 300, format: 'picture', nullable: true },
```

```ts
image(film.field('poster'), icon('movie'), 'Poster')
```

`media.playback.v1` has one already, `artwork`.

Haku fetches the picture, makes it at most 512 pixels a side, and serves it to displays. They never load the URL themselves.

- The host must be one you [declared](requests.md). A secret works in the URL, but headers can't be sent.
- Ask your service for a small version. Haku takes up to 10 MB.
- Report a new URL when the picture changes. Haku keeps the old one under the same URL.
- The second argument of `image` shows when there is no picture.

Some services, such as news feeds, keep pictures on websites you can't list. This allows any public one:

```ts
pictures: { purpose: 'Shows the pictures in your feeds' },
```

## Photos

A photo service can offer its photos for backgrounds and the Photos widget. Declare what someone can pick, in your own words:

```ts
photos: { picks: ['album', 'favourites', 'photo'], search: true },
```

`browse` fills the picker, `search` finds photos by text, and `resolve` lists every photo the picks hold now:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeContext } from 'haku-sdk/runtime'

type Settings = { address: string }
type Album = { id: string; title: string; count: number; photos: { id: string; width: number; height: number; taken: string }[] }

const get = async <T>(ctx: RuntimeContext<Settings>, path: string) =>
  (await ctx.fetch(ctx.settings.address + path, { headers: { 'x-api-key': ctx.secret('apiKey') } })).json<T>()
const image = (ctx: RuntimeContext<Settings>, id: string, size: string) =>
  ({ url: `${ctx.settings.address}/photos/${id}?size=${size}`, headers: { 'x-api-key': ctx.secret('apiKey') } })

export const { catalog, refresh, browse, resolve } = defineRuntimeModule<Settings>({
  // A service with nothing but photos lists no resources.
  catalog: () => [],
  refresh: () => [],
  async browse(ctx, { path }) {
    if (path === null) {
      const albums = await get<Album[]>(ctx, '/albums')
      return { collections: albums.map(({ id, title, count }) => ({ kind: 'album', id, label: title, count, path: id })) }
    }
    const { photos } = await get<Album>(ctx, `/albums/${path}`)
    return { photos: photos.map(({ id, taken }) => ({ id, image: image(ctx, id, 'small'), takenAt: taken })) }
  },
  async resolve(ctx, { picks }) {
    const albums = await Promise.all(picks.map(({ id }) => get<Album>(ctx, `/albums/${id}`)))
    return {
      photos: albums.flatMap(({ photos }) => photos).map(({ id, width, height, taken }) =>
        ({ id, width, height, takenAt: taken, image: image(ctx, id, 'large') })),
    }
  },
})
```

- An image is a URL, or `{ url, headers }`. Haku fetches it, up to 25 MB.
- `path` lets people look inside a collection and choose single photos.
- For more than one page, return `next`. Haku passes it back as `cursor`. Give `resolve` 250 to 500 photos a page, and 5,000 in all.
- `width` and `height` are the photo's size after rotation. `focus` is the point to keep when it is cropped.
- List a deleted album in `missing` instead of throwing.
- Keep a photo's `id` the same. Its URL may change.
