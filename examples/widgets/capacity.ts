import { preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { capacity } from './adjustment.ts'
const base = capacity()

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { zone: { isOn: true, unit: 'GB', target: 50, min: 10, max: 100, step: 5, current: 32, mode: 'auto', modes: ['cool', 'auto', 'heat', 'fan_only'] } } })
