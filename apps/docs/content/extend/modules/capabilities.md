---
title: Your own data
description: Define a capability when none of Haku's fits.
---

A capability is the shape of a report and the actions it takes. Use [one of Haku's](../reference/capabilities.md) when it fits: other widgets can then show your data, and yours can show other services'. For anything else, define your own.

```ts
import { defineCapability } from 'haku-sdk/extension'

export const shelf = defineCapability({
  name: 'demo.films.shelf.v1',
  report: {
    type: 'object',
    required: ['films'],
    properties: {
      films: { type: 'array', maxItems: 20, items: {
        type: 'object',
        required: ['id', 'title', 'poster'],
        properties: {
          id: { type: 'string', maxLength: 64 },
          title: { type: 'string', maxLength: 80 },
          poster: { type: 'string', maxLength: 300, format: 'picture', nullable: true },
        },
      } },
    },
  },
  actions: {
    play: { args: { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 64 } } } },
  },
})
```

List it in `haku.config.ts` with `capabilities: [shelf]`. The widget reads it like any other: `input('shelf', 'demo.films.shelf.v1')`.

The name starts with your extension's `id` and ends in a version.

## Schema

| `type` | Options |
| --- | --- |
| `object` | `properties` (up to 32), `required` |
| `array` | `items`, `maxItems` (needed, up to 400) |
| `map` | `values`, `maxEntries` (needed, up to 400), for keys the report chooses |
| `string` | `maxLength` (needed, up to 4,096), `enum`, `format: 'picture'` |
| `number`, `integer` | `minimum`, `maximum` |
| `boolean` | |

Any of them can be `nullable`. Nest up to 6 levels. A full report must fit in 64 KB, so choose `maxItems` and `maxLength` to match.

An action takes up to 8 plain values. A slider needs an action with one number, and a toggle one with one boolean.

## Make it easy to draw

A widget can't calculate, so report what it shows: `total` beside the list, a `status` with its `label`, the list already sorted. Report times as UTC text and let the widget format them.

## Changing it

A new release may change a capability's shape, because your widgets and module switch together. Keep resource keys the same, so widgets keep the resource someone picked. Haku 0.1 refuses such a release.

## A report for one widget

`refresh` reports the same value to every widget. When an input passes [settings](../widgets/settings.md#settings-your-extension-needs), export `report` to answer for them:

```ts
import { defineRuntimeModule } from 'haku-sdk/runtime'

type Book = { title: string; added: string; read: boolean }

export const { catalog, refresh, report } = defineRuntimeModule({
  catalog: () => [{ key: 'shelf', label: 'Shelf', capabilities: ['demo.books.v1'] }],
  async refresh(ctx) {
    const books = await (await ctx.fetch('https://api.example.com/books')).json<Book[]>()
    await ctx.store.set('books', books)
    return [{ key: 'shelf', capability: 'demo.books.v1', value: { books: books.slice(0, 20) } }]
  },
  async report(ctx, { settings }) {
    const books = await ctx.store.get<Book[]>('books')
    if (!books) return null
    const sort = settings.sort === 'added' ? 'added' : 'title'
    const shown = settings.unread ? books.filter(book => !book.read) : books
    return { books: shown.sort((a, b) => a[sort].localeCompare(b[sort])).slice(0, 20) }
  },
})
```

- Return the value alone, in the capability's shape. Null shows what `refresh` reported.
- Haku asks about once a minute while the widget shows, and again when `refresh` reports. Widgets with the same settings share an answer, so answer from what you fetched before.
- `refresh` must still report the resource: the widget is only as fresh as that.

Try it with `haku dev --report 'demo.books.v1:{"sort":"added"}'`, or `module.report` in a [test](testing.md).
