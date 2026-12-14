import { type V3Ref, icon, input, numberSetting, setting, stack, text, textSetting, value, widget } from '@haku/sdk/v3'

const sensor = input('sensor', 'sensor.number.v1')
const settings = {
  label: textSetting('Label', 'Temperature'),
  digits: numberSetting('Decimals (-1 uses sensor precision)', -1, -1, 2),
}
const heading = stack({axis:'horizontal',align:'center',justify:'between',gap:6},
  text(setting(settings,'label'),'label',{family:'mono',size:11,weight:'regular',transform:'uppercase'}),
  icon('thermometer',undefined,14),
)
const reading = (size:number,digits:V3Ref) => value(sensor.field('value'), {
  unit:sensor.field('unit'),unitStyle:'compact',digits,fallbackDigits:sensor.field('digits'),fallback:'—',
  typography:{family:'sans',weight:'thin',size},
})
const selectedDigits = setting(settings,'digits')

export default widget('demo.readout', '1.0.0', 'Readout', [sensor], {
  '1x1': {padding:2,root:reading(24,selectedDigits)},
  '2x1': {padding:14,root:stack({axis:'vertical',justify:'center',align:'stretch',gap:4},heading,reading(24,selectedDigits))},
  '2x2': {padding:14,root:stack({axis:'vertical',justify:'between',align:'stretch',fill:true},heading,reading(40,selectedDigits))},
}, settings)
