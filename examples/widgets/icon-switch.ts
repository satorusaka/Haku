import { preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { switchWidget } from './switches.ts'

// Icon switch (ADR-033, HAK-291): a switch shown as a lit icon chip on the surface, for a lock or a door.
const base = switchWidget('demo.icon-switch', 'Icon switch', 'power', true)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Coffee machine' }, reports: { control: { isOn: true } } })
