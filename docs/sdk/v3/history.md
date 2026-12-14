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

## Caps

Each kind fits the capability schema limits of 400 items and a 64 KiB worst-case report: samples 400, envelope buckets
64, delta buckets 168 (7 days hourly), state intervals 200, and 48 coverage and 48 gap spans.

## Lab fixtures

`apps/server/dev/v3/history-fixtures.mjs` serves seven resources ending at the dev clock, each checked at startup:
indoor temperature with an outage (latest 22.8, extrema 20.4 and 24.1), outdoor temperature missing its last hour, 24
hours of energy with a reset and a partial current hour, a door with carry-in, an unknown hour and an ongoing opening,
plus stale, empty-but-complete and unavailable variants.
