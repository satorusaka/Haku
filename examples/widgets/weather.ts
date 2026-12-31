import { preview, setting, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Now (ADR-033, HAK-837): the weather where you are. One row is the heading alone; 2×2 adds the condition in words and
// when rain is next likely, wider tiles what it feels like, the humidity and the UV, and 4×2 the wind too.
const settings = nameSettings('Weather')
const p = parts(setting(settings, 'label'))

const base = widget('demo.weather', '1.0.0', 'Now', [weather], {
  '2x1': p.single(2), '3x1': p.single(3), '4x1': p.single(4),
  '2x2': p.tile(2, 12, p.outlook), '3x2': p.tile(3, 12, p.details(false)), '4x2': p.tile(4, 12, p.details(true)),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
