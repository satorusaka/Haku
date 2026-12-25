# List inputs

An input may bind one resource or several. `multiple: { max }` on an input declaration lets the Owner bind up to `max`
resources (at least 2, at most 32; 32 when `max` is left out) in order. What the widget reads depends on the capability
(HAK-481):

- **Combined.** `calendar.range.v1` merges its calendars into one report (see [calendar](calendar.md)). A combined input
  takes no controls.
- **List.** Every other capability reads as a list: the report is `{ entries }`, one entry per bound resource in
  binding order. Any widget can take a list; nothing about it is specific to a capability.

```ts
const lights = input('lights', 'light.power.v1', { multiple: { max: 8 } })
lights.entries // the list, for repeats and charts
```

A list input has no top-level report fields: `lights.isOn` fails with `FIELD_MISSING`; read fields from an entry.

## Entries

Each entry is the resource's capability report (its fields are absent while that resource has no report) plus `entry`:

| Field | Meaning |
| --- | --- |
| `entry.key` | The resource ID. |
| `entry.name` | The Owner's name for this entry in this widget, else the resource's label. |
| `entry.icon` | The resource's icon, when it has one. |
| `entry.color` | A categorical paint from `calendarColors` (`amber`, `blue`, `red`, `green`, `purple`, `teal`, `pink`, `grey`): by place in the list, unless the Owner picks one. |
| `entry.index` | The entry's place, from 0. |
| `entry.availability` | `ready`, `stale` or `unavailable` (no report, or its integration is offline). |

The whole input is `loading` until at least one entry has reported, then `ready` when any entry is ready, `stale` when
any is stale, else `unavailable`. Power and energy entries are converted to the first entry's unit where they can be
(W, kW, MW; Wh, kWh, MWh). When the entries still carry different units, the report has `mixedUnits: true` and Studio
warns, since they can't share one scale. History entries are not converted.

The Owner's names and colours live on the placed widget: `inputEntries[inputKey][resourceId] = { name?, color? }`
(`v1InputEntriesSchema`). Only list inputs take them (`UNKNOWN_WIDGET_INPUT` otherwise).

In Studio every input that takes several resources, list or combined, uses one picker (HAK-483): rows in binding order
that drag by their handle or move with the arrow keys and Move up / Move down, Remove, and Add up to `max`. A list
entry's row renames it and picks its colour in this widget; a calendar's swatch is the calendar's own colour, which the
Owner changes for every widget (HAK-371), and calendars aren't renamed.

## Several as one

`combine` also reads the entries as one report, under `<alias>.all` (HAK-672). It names each field and how to combine it:

```ts
const servers = input('servers', 'example.docker.updates.v1', { multiple: { max: 8, combine: {
  count: 'sum', checkedAt: 'max', items: { by: ['name'] },
} } })
servers.all('count')  // the total
servers.all('items')  // every server's items in one list, by name
servers.picked        // how many the Owner picked
servers.missing       // how many of them have no report
```

| Rule | Field | Result |
| --- | --- | --- |
| `'sum'` | number | The numbers added up. |
| `'max'` | number or text | The highest number, or the latest of ISO times. |
| `'first'` | any | The first entry's own that has one. |
| `{ by: [...], descending?: true }` | list of objects | The lists joined and sorted by those fields of the items, cut to the capability's own `maxItems`. |

Each item of a joined list also has the `entry` it came from, so a row can show `item['entry.name']`. The entries
themselves leave a joined list out, so the report carries every item once. A rule that doesn't fit its field, a history
input or a calendar fails with `MULTIPLE_INPUT`. The host combines (`combineList`), in the snapshot and in Studio.

An entry that isn't answering adds nothing to a total, so say so with `missing`.

## Repeats

Repeat over `<alias>.entries` like any list. Inside the repeat, `$item` refers to the entry, so `entry.name`,
`entry.color` and the capability's fields read per entry.

## Controls

A list input's controls act on one entry each (HAK-482). They go in a `repeat` over that input's entries or a list it
combines, or as a button on a row of a `fitList` over one; anywhere else they fail with `ENTRY_CONTROL`, and drawer controls on a list input fail with
`MULTIPLE_INPUT`. Each repeated cell is its own control: the host keeps its pressed, pending and failed state apart,
the renderer's intent carries the entry's resource ID (`entry`), and the command request carries it as `resourceId`.
Grants are kept per binding, so each entry's actions are offered (`availableActions[].resourceId`) only while that
entry is ready and control is allowed.

`examples/widgets/switch-grid.ts` is a grid of switches over up to eight lights.

## Charts

A chart source may name a list input's entries and the list each entry holds:

```ts
sources: { power: { ref: 'meters.entries', each: 'samples' } }
```

The chart draws one copy of every mark on that source per entry, and `paint: 'entry'` paints each copy in its entry's
colour; the legend names each by its entry name. A source with `each` that isn't a list field of a list input's
entries fails with `CHART_EACH`. Marks on such a source count toward the chart's budgets once per possible entry.

A chart may also draw the entries themselves as one list, without `each` (HAK-484, HAK-486): `categories('entry.name')`
puts one bar per entry, and `plot.parts(…, { paint: 'entry' })` one part of a whole per entry in its colour
([charts](charts.md#bars)). `examples/widgets/rooms.ts` and `power.ts` do both.

`historyInput(alias, capability, request, { multiple: { max } })` declares a history list input; its `series` is that
source, so a "Compare" chart draws one line per entry. History is read per resource and composed on the host
(`readHistory` with every bound ID).
