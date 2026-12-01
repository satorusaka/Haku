// The built-in widgets, written with the SDK. HAK-118 seeds them in place of the version 1 packages.
import calendar from './calendar.ts'
import climate from './climate.ts'
import clock from './clock.ts'
import date from './date.ts'
import light from './light.ts'
import media from './media.ts'
import text from './text.ts'

export const builtins = { light, clock, date, text, media, calendar, climate }
export default builtins
