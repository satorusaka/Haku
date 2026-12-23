import { preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { dimmable } from './dimmable.ts'
const base = dimmable('demo.dimmer', 'Panel', 'demo.dimmer.v1', '#83B3FF')

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { device: { isOn: true, level: 64 } } })
