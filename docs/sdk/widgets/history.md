# Bounded history reports

Status: lab contract (HAK-227). Charts that read these reports come next (HAK-228 onward). The design is Widget Framework doc 16.

A history input is bound to one of four capabilities. Each is a different kind of evidence, so a binding can never treat a
meter as a series or rebuild a door timeline from averages.

| Capability | List | Use it for |
| -- | -- | -- |
| `history.sample.v1` | `samples: {at, value \| null}[]` | Raw readings such as temperature |
| `history.envelope.v1` | `buckets` with timed `first`, `last`, `min`, `max` and `count` | Long windows that keep exact peaks |
| `history.delta.v1` | `buckets` with `delta \| null`, `partial`, `reset` | Energy and other meters |
| `history.state.v1` | `intervals` with `state` open, closed or unknown, and `carryIn` | Doors, motion and other binary sensors |

Every report also carries `window`, `zone`, `resolution`, `maxItems`, `coverage`, `gaps`, `asOf`, `generatedAt`,
`freshUntil` and `revision`. Instants are UTC RFC 3339 strings ending in `Z`, and every span is half-open: `[start, end)`.

## What the contract guarantees

`checkHistory(report)` returns either issues or a normalised report. It never repairs anything that would need a guess.

- Lists are sorted, exact duplicate samples collapse, and two different values at one instant become a break (`null`).
- Coverage is coalesced. Any time up to `min(asOf, window.end)` that is neither covered nor a declared gap becomes an
  `unknown` gap. Time after `asOf` is unobserved, not missing.
- It rejects reversed spans, instants with offsets, nonfinite values, items outside the window or after `asOf`, coverage
  that overlaps a gap, overlapping buckets or intervals, an open-ended interval that is not last, carry-in after the first
  interval, a partial bucket that is not the latest, envelope extremes outside their bucket, and more items than `maxItems`.
  Too many items means renegotiate, never slice.

`summarizeHistory(report, now)` states only what the report proves: exact extrema (earliest on a tie), the latest
reading, the known subtotal of a meter (an unknown bucket makes it incomplete), confirmed openings (a closed interval
ending where an open one starts; carry-in and unknown → open do not count) and whether the last state is ongoing, which
holds only while the report is fresh.

`negotiateHistory(request, offer)` picks the effective profile. A different kind, an unsupported window or resolution, or
a cap smaller than the request fails explicitly.

## The previous period

A history request with `compare: 'previous'` (HAK-485) also reads the same profile one period earlier, up to the same
point: an elapsed window (6h, 24h, 7d) is compared with the window that ends where it starts, and `localDay` with the
day before until the same time of day (`historyPreviousPeriod`). The host reads it from the provider with the window as
it stood at that instant (a `HistorySource` takes `at`), cuts it with `historyPreviousOf` (a delta bucket across the cut
counts for the part before it) and adds it to the served report as `previous: { window, latest, min, max, total }`. A
provider never sends it; `checkHistory` refuses one that doesn't end before the window or holds anything but numbers
and nulls. A previous period that can't be read leaves the comparison null and never fails the report.

The summary then states the value against it (`historyChange`): the headline is the known total for delta history and the
latest reading for samples and envelopes. `summary.previous` is that headline then, `summary.change` now minus then and
`summary.changePercent` the change as a percentage of then; each is null without a previous period, where either headline
is unknown, and the percentage also when the previous headline is zero. Reading them from an input that doesn't compare
fails validation with `HISTORY_COMPARE`, since they would always be null. The second read costs the provider one more
request per report refresh, so only ask for it where the widget shows it.

## Windows

`6h`, `24h` and `7d` end now. The local windows follow the household zone's calendar (HAK-488), midnight to midnight:
`localDay` is today, `local7d` and `local14d` the last 7 or 14 days with today, and `localMonth` this month from its 1st.
Day buckets of a local window line up with the days, so day bars fill their slots, and the previous period of one is
the same span before it up to the same time into it (the same days of last month, never past its end).

An input's request may differ by tile size (`historyByFootprint`), and its window may be a choice setting so the Owner
picks the period (see [charts](charts.md#owner-settings)). Hosts read the placed request with `historyRequestFor`.

The summary also carries the latest bucket's own values (HAK-488): `summary.lastTotal` (a delta bucket's total, today so
far on day buckets) and `summary.lastMin` and `summary.lastMax` (an envelope bucket's low and high, today's range);
`summary.mean`, the average known reading or bucket; and for state history `summary.openings`, `summary.ongoing` and
`summary.since` (P-HAK-18). Each is null where the kind has none.

## Caps

Each kind fits the capability schema limits of 400 items and a 64 KiB worst-case report: samples 400, envelope buckets
64, delta buckets 168 (7 days hourly), state intervals 200, and 48 coverage and 48 gap spans.

## Lab fixtures

`apps/server/dev/widgets/history-fixtures.mjs` serves seven resources ending at the dev clock, each checked at startup:
indoor temperature with an outage (latest 22.8, extrema 20.4 and 24.1), outdoor temperature missing its last hour, 24
hours of energy with a reset and a partial current hour, a door with carry-in, an unknown hour and an ongoing opening,
plus stale, empty-but-complete and unavailable variants.
