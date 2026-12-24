// Which rows a scrolling list draws while newer ones wait for its loop to come round (HAK-347, HAK-630), kept apart from
// React so it can be tested.

type Pins<Row> = { pinned: (row: Row) => boolean; key?: (row: Row) => unknown }

/** Which rows are pinned: by key where the list has one, else only how many. Pinned rows come first. */
export function pinsOf<Row>(rows: Row[], { pinned, key }: Pins<Row>) {
  const found = rows.filter(pinned)
  return JSON.stringify(key ? found.map(row => key(row) ?? null) : found.length)
}

/**
 * The rows to draw: pinned ones stand still, so they always say what is newest, and the moving ones stay as they were.
 * `now` says the pinned rows are other rows than before, such as a service that just went down, so nothing should wait.
 */
export function heldRows<Row>(held: Row[], fresh: Row[], pins: Pins<Row>) {
  const count = held.filter(pins.pinned).length
  const now = pinsOf(held, pins) !== pinsOf(fresh, pins)
  return { rows: now ? held : [...fresh.slice(0, count), ...held.slice(count)], now }
}
