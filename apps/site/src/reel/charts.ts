// Every chart widget, over six arrangements of the 6 by 4 grid. Lines sweep in; bars, rings and numbers start from nothing and
// grow once their readings arrive.
import { manifests, type Tile } from '../haku'
import type { Piece } from './clusters'

const previewOf = (w: string, footprint: string) => {
  const { preview } = manifests['haku.' + w]
  return structuredClone(preview.footprints?.[footprint]?.reports ?? preview.reports) as Record<string, any>
}
/** The same reading before anything was measured. */
function empty(report: any): any {
  const out = structuredClone(report)
  for (const one of out.entries ?? [out]) {
    if (typeof one.value === 'number') one.value = one.unit === '°C' ? 20 : one.unit === 'kW' ? one.value / 100 : 0
    for (const bucket of one.buckets ?? []) {
      if ('delta' in bucket) bucket.delta = 0
      if (bucket.max) for (const part of ['first', 'last', 'max']) bucket[part] = { ...bucket[part], value: bucket.min.value }
    }
  }
  return out
}
const at = (w: string, col: number, row: number, cols: number, rows: number, set?: Tile['set']): Piece => ({ w, at: [col, row, cols, rows], ...(set ? { set } : {}) })
const grown = (piece: Piece, change: (reports: Record<string, any>) => void = () => {}): Piece => {
  const reports = previewOf(piece.w, piece.at[2] + 'x' + piece.at[3])
  change(reports)
  return { ...piece, report: Object.fromEntries(Object.entries(reports).map(([alias, r]) => [alias, empty(r)])), grow: reports }
}
const reading = (value: number, unit: string) => (reports: Record<string, any>) => Object.assign(reports.sensor, { value, unit })

// The renderer's own reveal, which these widgets leave off: their lines draw themselves from the left.
for (const w of ['sensor-graph', 'compare']) {
  const reveal = (node: any): void => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'chart') node.reveal = true
    Object.values(node).forEach(reveal)
  }
  reveal(manifests['haku.' + w].layouts)
}

const humidity = () => grown(at('gauge', 4, 0, 2, 2, { label: 'Humidity' }))
const battery = (col: number, row: number) => grown(at('gauge', col, row, 2, 1, { label: 'Car battery', icon: 'battery_full', color: 'green' }), reading(76, '%'))
export const charts: Record<string, Piece>[] = [
  { graph: at('sensor-graph', 0, 0, 4, 2), humidity: humidity(), energy: grown(at('delta-stat', 0, 2, 2, 1)), battery: battery(0, 3), compare: at('compare', 2, 2, 4, 2) },
  { month: grown(at('usage-bars', 0, 0, 4, 4)), parts: grown(at('parts', 4, 0, 2, 2)), graph: at('sensor-graph', 4, 2, 2, 2) },
  { week: grown(at('usage-bars', 0, 0, 2, 2)), track: grown(at('track-bars', 2, 0, 4, 2)), range: grown(at('range-bars', 0, 2, 4, 2)), parts: grown(at('parts', 4, 2, 2, 2)) },
  { columns: grown(at('columns', 0, 0, 4, 2)), humidity: humidity(), week: grown(at('usage-bars', 0, 2, 2, 2)), needles: grown(at('needle-bars', 2, 2, 4, 2)) },
  { levels: grown(at('category-bars', 0, 0, 4, 4)), humidity: humidity(), graph: at('sensor-graph', 4, 2, 2, 2) },
  { timeline: at('timeline', 0, 0, 4, 2), humidity: humidity(), graph: at('sensor-graph', 0, 2, 2, 2), heatmap: at('heatmap', 2, 2, 4, 2) },
]
/** By scene; the empty canvas, the first and the last share one, so the film loops. */
export const chartColors = [
  ['#9fc3f5', '#8fe3cb', '#c9b8f7', '#ffd9a0'],
  ['#9fc3f5', '#8fe3cb', '#c9b8f7', '#ffd9a0'],
  ['#ffd48a', '#9fc3f5', '#ffc2a0', '#8fe3cb'],
  ['#8fd6e8', '#ffd48a', '#9fc3f5', '#b9ecae'],
  ['#ffc98f', '#8fe3cb', '#f9b6cc', '#ffe0a0'],
  ['#b9ecae', '#8fe3cb', '#d3e8a0', '#9fc3f5'],
  ['#9fc3f5', '#8fe3cb', '#c9b8f7', '#ffd9a0'],
]
