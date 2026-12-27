# Fitted lists and Up Next

[Visual baseline](https://linear.app/haku-displays/document/20-widget-visual-baselines-v2-parity-calendar-round-3-and-widget-tint-65287a89068b) · [Shared layout contract](README.md#layout-and-environment)

The public SDK composes [Up Next and Deadlines](../../../examples/widgets/upcoming.ts) from the same event card. The row uses a stack, a categorical strip, title and optional location, and localized times. `modify` applies padding before the translucent accent background and clip. `tone(item.color)` paints the clipped card and its accent text in the event's calendar colour, the one the Owner set for that calendar ([calendar colours](calendar.md#calendar-colours)). The calendar's colour stays in tinted appearance (`tone(item.color, { tinted: 'keep' })`, HAK-439); Deadlines' cards follow the key. `remainderBy` draws a mark per colour beside "N more", and `remainderTinted: 'keep'` keeps those too. The type hierarchy and written content remain visible when colours converge.

```ts
fitList(source.field('events'), {
  limit: 12,
  end: item => item.end,
  sortBy: item => item.start,
  groupBy: item => item.start,
  heading: day => value(day, { format: 'relativeDay' }),
  leading: today => value(today, { format: 'day', accent: true }),
  emptyDay: label('No more events'),
  empty: label('No upcoming events'),
  row: item => eventCard(item, false),
  remainder: moreLine({ one: 'event', other: 'events', marks: 'color' }),
})
```

The current-day heading uses the host’s civil date. When the list has a leading heading, ongoing intervals with an earlier start can appear under it and no duplicate day heading is shown. An empty-day label requires complete coverage and future rows. A complete empty feed keeps its date and centres its empty message. Date-only endpoints are interpreted as civil dates with an exclusive end. Timed endpoints use their instants. Day grouping and relative labels use the selected timezone. Time labels follow the host’s hour cycle. Stable equal-start order preserves the original report order.

Fitting measures the header, whole rows, each row’s first group heading and the footer. If hiding optional locations and the empty-day note ("No more events") allows another whole row, the list uses the compact version. A known, complete report shows the count of hidden rows and may show categorical ticks gathered from those rows. The SDK only knows the rows supplied by the current feed. Exact totals across overlapping sources need upstream deduplication by stable occurrence ID. Partial or stale coverage uses a qualitative footer. Tick colours are decorative and omitted from accessibility output.

`days` keeps only rows whose day (of `sortBy`, else `groupBy`) falls in the next N days, today first; a row already under way counts as today's, and rows past the window neither show nor count toward "N more". It takes 1–31 or a ref, usually a choice setting, where 0 keeps every day. Up Next's Days setting (1, 3 or 7 days, or All) uses it at 4×4 and 4×6, as v2's Calendar agenda did (HAK-354). The list must have `sortBy` or `groupBy` (`LIST_DAYS`). Keep the window inside the input's requested range: `upcoming` covers 31 days.

A condition `{ field: item.due, days }` counts days the same way for `filter`, `count` and `when` (HAK-736), without needing `sortBy`: 1 is by today, and a ref that reads 0 is every day. An item without a time is by any day. `{ field: item.due, before: clock.today }` is overdue.

Conditions tell where a row is in time (HAK-705): `{ field: item.start, after: clock.now }` holds until the row begins, and with `not: true` once it has. `mark` takes such conditions and marks the first row that matches in the list's order, and every row at the same time by `sortBy` or `groupBy`. `row`, `filter` and `pin` read it as `marked` (`$list.marked`), which fails validation in a list without `mark`. Rows that are over or past `days` are never marked; rows that `filter` leaves out can be. [Programme](../../../examples/widgets/programme.ts) gives what is on, what is next and the rest each their own ink.

A face too small to spare a line for the count, such as a 2×1 departures board, sets `remainder: false`: the list fits whole rows into the full height and draws no "N more" line. Otherwise `remainder` may draw the line itself (HAK-706): it is one node, measured like the host's own line, and reads `$list.text` (the host's words in the household's language: "2 more", or "More items" and "Coverage incomplete" when the total is unknown), `$list.remaining` (null when unknown) and `$list.rest` (the rows left out, as a source for `repeat`). [`moreLine`](../../../examples/widgets/more-line.ts) builds the built-ins' "2 more events" with a mark in each colour. While not even one row fits, the host says "Unavailable" in its place.

A list can scroll instead (HAK-347): `overflow: 'scroll'`. While every row fits, nothing moves. When rows don't fit, pinned rows stay at the top under a hairline and the rest loop as the marquee does, vertically: a 3 s pause with the first rows showing, then 15 units a second up past the last row and a 16-unit gap until the first row is back, then the pause again. The top edge fades only while the rows move; the bottom edge fades while they overflow. The list draws no "N more" line, and text inside it never marquees: a long line ends with an ellipsis. It joins the tile's marquee cycle, so a marquee elsewhere on the tile pauses and starts with it, holding for the list's longer pause, and like a marquee it starts from the top each time its page comes up. The loop holds at most `limit` rows. When the rows change while they move (a re-sort, a row added or gone), the list keeps drawing the rows it started with and takes the new ones in the pause at the top, so text never swaps under a moving row; countdowns stay right meanwhile because they count from instants. Pinned rows don't move, so they always show what is newest. When other rows become pinned, such as a service that just went down, the list takes every change at once and starts again from the top (HAK-630). Give the list a `key`, so it can also tell when one pinned row takes another's place. A stable order, such as the bus Departures list sorted by service number, means fewer changes to take in. Under reduced motion and Low power the list fits rows and says "N more" as without the option.

## Paged lists

`overflow: 'page'` shows whole rows a page at a time, with arrows and a count such as "1–4 of 6" when they don't all fit (HAK-616). Use it for a list people act on, since a row with a button can't scroll away under a finger. Read-only lists can scroll.

```ts
fitList(updates.field('items'), {
  limit: 40,
  key: item => item.id,
  overflow: 'page',
  empty: label('Everything is up to date'),
  row: item => updateRow(item),
})
```

**Where the arrows go.** On a big tile, such as 4×4, leave them where the list puts them: below its rows, with the count at the left. On a small one, such as 4×2, place `pager()` in the header, so the rows get the whole height below it. Each size has its own layout, so a widget can do both:

```ts
'4x4': stack({ axis: 'vertical', fill: true }, header, updatesList),
'4x2': stack({ axis: 'vertical', fill: true }, stack({ axis: 'horizontal', align: 'center', justify: 'between' }, title, pager()), updatesList),
```

- `pager({ count: false })` leaves out the count. A placed pager takes no room while every row fits.
- A layout with a `pager` has one, and exactly one paged list (`PAGER_LIST`).
- Pages [slide](motion.md#page-turns-hak-674) in the direction of the arrow, with nothing to declare.
- The arrows turn pages on that display only, and a minute without a touch on the tile goes back to the first page. A page past the end of a shorter list becomes the last one.
- A paged list draws no day groups, leading heading or "N more" line, so it takes no `groupBy`, `leading`, `emptyDay` or `remainder` options (`LIST_PAGE`). `sortBy`, `filter`, `pin` and `days` work as usual.
- Paging covers the rows in the report, up to `limit`. The count says "40+" when there are more.

## Buttons and switches on a row

A row can hold default [buttons](README.md#buttons), whose arguments read the row (HAK-616):

```ts
button(undefined, updates.action('update'), {
  label: 'Update', shape: 'pill', size: 'small', icon: 'download',
  args: { container: item.id },
  busy: [{ field: item.updating, equals: true }],
})
```

- The list needs a `key`: a text or whole number field that tells rows apart and is never null, such as an id of up to 256 characters (`LIST_KEY`). Busy and second-tap states then stay with their row when the list changes.
- The button's action belongs to the list's own input (`ACTION_INPUT`), and an argument that reads the row must suit the action's (`ACTION_ARGUMENT`, `FIELD_TYPE`).
- A list with `overflow: 'scroll'` can't hold controls (`LIST_CONTROL`). Besides buttons, a row takes only a `toggle` (HAK-735).
- A `toggle` says which row it is for with `args`, checked as a button's. They can't name its own `arg`. The switch is as wide as its row, with a 44 px target.
- Make rows at least 40 units tall. The list adds 4 between them, which keeps the buttons' 44 px targets apart.
- Taps on different rows don't replace each other, but a device runs one command at a time and a command expires after 8 seconds. Start long work in the module and answer at once, then report progress in a field such as `updating`.

## Rows that leave, close up and wrap

- `linger` (0 to 10 seconds) keeps a row that stops matching `filter` where it was, so a tick can be taken back (HAK-735). It needs `filter` and `key` (`LIST_LINGER`). A row that leaves the report goes at once.
- Rows of a list with a `key` [move](motion.md#rows-hak-735) to their new places when one comes or goes. Lists that scroll or have pages don't.
- `flow: 'wrap'` sets rows one after the other at their own widths, `gap` apart, and on to a new line when they don't fit. The list shows as many as fit with "N more" after them. It takes no `overflow`, `groupBy`, `leading` or `emptyDay` (`LIST_FLOW`).

## Beyond calendars

The list is not only for calendars. The [Singapore bus arrivals](https://github.com/satorusaka/haku-sg-bus-arrivals) extension lists a stop's services after its hero this way, with its own `remainder` line. Its minutes use `value(next, { format: 'duration', direction: 'until', style: 'minutes', words: { zero: 'Arr' }, unit: 'min' })`: whole minutes from now until the instant, rounded down and never below 0, counting down with the host's clock, and `words.zero` names 0. `filter` keeps only rows matching its conditions, and `pin` moves matching rows to the top with each part keeping its order; with `among` against a text setting they give a per-tile list of favourites, as the bus extension's Favourites and Departures widgets do (HAK-346). Wrap such a row in a column: the host gives a bare row directly in a list entry a tinted card, as Up Next's.

The browser proofs cover 2×2, 4×2, 4×4 and 4×6 using synthetic Round 3 reports at both zooms. The explicit states cover complete empty, long title and location, partial coverage and 12-hour formatting. Run `node packages/renderer-react/visual/widget-up-next.mjs` and find the generated captures in `examples/widgets/dist/evidence/calendar/`. Month, Two Months, Up Next + Month, Three Days and Week require date grids, event lanes and bounded range data. They remain outside this Up Next implementation.
