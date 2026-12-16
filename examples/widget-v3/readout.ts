import { type V3Ref, caption, icon, iconSetting, input, numberSetting, setting, stack, text, textSetting, value, widget, preview } from '@haku/sdk/v3'
import { moment } from './samples.ts'

const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Label', 'Temperature'),
  icon: iconSetting('Icon', 'device_thermostat'),
  digits: numberSetting('Decimals (-1 uses sensor precision)', -1, -1, 2),
}
const heading = stack({axis:'horizontal',align:'center',justify:'between',gap:6},
  caption(setting(settings,'label')),
  icon(setting(settings,'icon'),undefined,14),
)
const reading = (scale:'s'|'l'|number,digits:V3Ref) => value(sensor.field('value'), {
  unit:sensor.field('unit'),unitStyle:'compact',digits,fallbackDigits:sensor.field('digits'),fallback:'—',
  ...(typeof scale === 'number' ? {typography:{weight:'thin',size:scale}} : {scale,typography:{weight:'thin'}}),
})
const selectedDigits = setting(settings,'digits')

const base = widget('demo.readout', '1.0.0', 'Readout', [sensor], {
  // A 1×1 reading needs the room: the tight inset, and 20 px so a reading such as −18.3 °C still fits at 75%.
  '1x1': {padding:'tight',root:reading(20,selectedDigits)},
  '2x1': stack({axis:'vertical',justify:'center',align:'stretch',gap:4},heading,reading('s',selectedDigits)),
  '2x2': stack({axis:'vertical',justify:'between',align:'stretch',fill:true},heading,reading('l',selectedDigits)),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Living room' }, reports: { sensor: { value: 22.8, digits: 1, unit: '°C' } } })
