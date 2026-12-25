import { angularSlices, type WidgetScenePaintStop } from '@haku/contracts/widgets'

/** One flat slice: degrees clockwise from the gradient's start, the two stops it lies between and how far along it is. */
export type AngularSlice = { from: number; to: number; a: WidgetScenePaintStop; b: WidgetScenePaintStop; mix: number }

/** A slice wider than this would bow inside the circle it has to cover, so flat stretches are split too. */
const widest = 90

/**
 * The slices of an angular gradient over a full turn. The stops cover `sweep` degrees. The rest of the turn holds the
 * last colour for its first half and the first colour for its second, so a round line cap past either end keeps it.
 * A stretch between two equal stops is flat, so it takes a few wide slices instead of many thin ones.
 */
export function angularSliceList(stops: WidgetScenePaintStop[], sweep: number): AngularSlice[] {
  const slices: AngularSlice[] = []
  const turn = Math.min(360, Math.abs(sweep)), rest = 360 - turn, step = turn / angularSlices
  const fill = (from: number, to: number, a: WidgetScenePaintStop, b: WidgetScenePaintStop) => {
    if (to - from < 1e-6) return
    const flat = a[1] === b[1] && JSON.stringify(a[2] ?? 1) === JSON.stringify(b[2] ?? 1)
    const count = Math.ceil((to - from) / (flat ? widest : step) - 1e-6)
    for (let i = 0; i < count; i++)
      slices.push({ from: from + (to - from) * i / count, to: from + (to - from) * (i + 1) / count, a, b, mix: flat ? 0 : (i + 0.5) / count })
  }
  const first = stops[0], last = stops.at(-1)
  if (!first || !last) return slices
  fill(0, first[0] * turn, first, first)
  stops.slice(1).forEach((stop, i) => fill(stops[i]![0] * turn, stop[0] * turn, stops[i]!, stop))
  fill(last[0] * turn, turn, last, last)
  fill(turn, turn + rest / 2, last, last)
  fill(turn + rest / 2, 360, first, first)
  return slices
}
