// Compile with the repository tsconfig, never imported by the CLI or public SDK.
import { artwork, input, numberSetting, photo, photosSetting, text, setting, value, widget } from 'haku-sdk/widgets'
const sensor = input('sensor','sensor.number.v1')
const config = { digits: numberSetting('Decimals',1,0,6) }
const readout = value(sensor.field('value'), { digits: setting(config,'digits') })
widget('demo.example','1.0.0','Sensor',[sensor],{'1x1':readout},config)
// @ts-expect-error A standard numeric report does not declare this field.
sensor.field('events')
// @ts-expect-error A read-only input does not accept a numeric command.
sensor.action('setLevel')
// @ts-expect-error Reference names are scoped to declared settings.
setting(config,'precision')
// @ts-expect-error Default must be numeric.
numberSetting('Decimals','auto',0,6)
// @ts-expect-error The footprint is explicit.
widget('demo.example','1.0.0','Sensor',[sensor],{compact:readout},config)
// @ts-expect-error Alias remains part of the symbolic binding.
const room: { ref: 'room.value' } = sensor.field('value')
const frames = { photos: photosSetting() }
widget('demo.frame','1.0.0','Frame',[],{'2x2':artwork(text(photo('place'),'caption'),{ image: photo('image'), fill: 'image' })},frames)
// @ts-expect-error A photo has no such field.
photo('camera')
