import { preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { switchWidget } from './switches.ts'

// Switch (ADR-033, HAK-291): anything that switches on and off. A circle at 1×1, a lit pill at 2×1 and a lit tile at 2×2.
const base = switchWidget('demo.switch', 'Switch', 'power_settings_new', false)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Coffee machine' }, reports: { control: { isOn: true } } })
