import { preview, setting, stack, widget } from '@haku/sdk/v3'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Weather (ADR-033, HAK-313): the weather where you are, as v2's. 2×1 and 3×1 the temperature and high and low, 4×1 to 6×1 one
// line, 2×2 to 3×3 the place, temperature and condition, wider tiles a header and from three rows the hours ahead
// (doc 36). The tile takes the condition's colour.
const settings = nameSettings('Weather')
const p = parts(setting(settings, 'label'))

const base = widget('demo.weather', '1.0.0', 'Weather', [weather], {
  '2x1..3x1': tinted(stack({ axis: 'horizontal', gap: 8, align: 'center', justify: 'between', fill: true },
    stack({ axis: 'vertical', gap: 0, align: 'start' }, p.small, p.highLow), p.glyphNow)),
  '4x1..6x1': tinted(stack({ axis: 'horizontal', gap: 8, align: 'center', fill: true },
    p.glyphNow, p.small, stack({ axis: 'vertical', gap: 0, align: 'start', justify: 'center', fill: true }, p.rainElse(p.conditionLine)), p.highLow)),
  '2x2..3x3': tinted(stack({ axis: 'vertical', gap: 2, align: 'stretch', justify: 'between', fill: true },
    stack({ axis: 'vertical', gap: 2, align: 'stretch' }, stack({ axis: 'horizontal', gap: 4, align: 'start' }, p.placeColumn(2), p.glyphNow), p.big),
    stack({ axis: 'vertical', gap: 2, align: 'stretch' }, p.conditionLine, p.rainElse(p.highLow)))),
  // Wider tiles: place and temperature left, glyph, condition and high and low right, and the hours ahead underneath as
  // many as fit from three rows up.
  '4x2..6x2': tinted(stack({ axis: 'vertical', gap: 0, align: 'stretch', justify: 'start', fill: true }, p.headerFit)),
  '4x3..6x4': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', justify: 'between', fill: true }, p.headerFit, p.hourColumns(false, p.rule()))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
