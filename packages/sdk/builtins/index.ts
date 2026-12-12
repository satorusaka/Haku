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
import blind from './blind.ts'
import cover from './cover.ts'
import garage from './garage.ts'
import fan from './fan.ts'
import forecast from './forecast.ts'
import hourly from './hourly.ts'
import daily from './daily.ts'
import lamp from './lamp.ts'
import warmth from './warmth.ts'
import slider from './slider.ts'
import stepper from './stepper.ts'
import switchWidget from './switch.ts'

export const builtins = {
  light, clock, date, text, media, calendar, climate, weather,
  // The basic control widgets (ADR-033).
  switch: switchWidget, 'icon-switch': iconSwitch, slider, stepper, button, mode, readout, status,
  // Covers (ADR-033 amendment): blinds and shades, covers you open and close, garage doors and gates.
  blind, cover, garage,
  // Lights (ADR-033 amendment): Light with its drawer, and Warmth on the tile.
  lamp, warmth,
  // Fans (ADR-033 amendment): Fan with its drawer.
  fan,
  // The weather widgets (ADR-033 amendment, December 2026): Weather (now), Forecast, Hourly and Daily.
  forecast, hourly, daily,
}
export { blind, calendar, cover, daily, fan, forecast, garage, hourly, lamp, readout, status, warmth, weather }
export default builtins
