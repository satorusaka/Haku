import { switchWidget } from './switches.ts'

// Switch (ADR-033, HAK-291): anything that switches on and off. A circle at 1×1, a lit pill at 2×1 and a lit tile at 2×2.
export default switchWidget('demo.switch', 'Switch', 'power_settings_new', false)
