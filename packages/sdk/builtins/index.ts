// The built-in widgets, written with the SDK. HAK-118 seeds them in place of the version 1 packages.
import calendar from './calendar.ts'
import climate from './climate.ts'
import clock from './clock.ts'
import date from './date.ts'
import light from './light.ts'
import media from './media.ts'
import text from './text.ts'
import weather from './weather.ts'
import button from './button.ts'
import iconSwitch from './icon-switch.ts'
import mode from './mode.ts'
import readout from './readout.ts'
import status from './status.ts'
import slider from './slider.ts'
import stepper from './stepper.ts'
import switchWidget from './switch.ts'

export const builtins = {
  light, clock, date, text, media, calendar, climate, weather,
  // The basic control widgets (ADR-033).
  switch: switchWidget, 'icon-switch': iconSwitch, slider, stepper, button, mode, readout, status,
}
export { readout, status }
export default builtins
