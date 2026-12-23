import { chart, historyInput, plot, widget, windowTime, preview } from 'haku-sdk/widgets'
import { moment, door as doorHistory } from './samples.ts'

// A door's last six hours as one lane (doc 17, plot 4). Known time is the lane, unknown time is hatched, open spans are
// the accent, and an opening still in progress ends at the report's cutoff.
const door = historyInput('door', 'history.state.v1', { window: '6h', resolution: 'raw', maxItems: 12 })

const base = widget('examples.door', '1.0.0', 'Door activity', [door], {
  '4x1': chart({ sources: { d: door.series }, scales: { x: windowTime() }, axes: ['x'], summary: 'transitions' },
    plot.interval('d', { x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' })),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { door: doorHistory() } })
