// Shared by the chart built-ins of HAK-490 (gauge, parts, category bars, columns): the Owner's colour choices and the
// neutral paints the mocks draw with. One colour per metric: the Owner picks it from the calendar colours, and a `tone`
// on the root paints every `accent` scene and chart mark in it. Tracks are a neutral grey (not the key colour's tint), so
// the grey track runs the whole arc or bar and the value is drawn over it.
import { choiceSetting } from '@haku/sdk/v3'

/** The calendar colours (`calendarColors`), which a `tone` takes, with their names in Studio. */
const colours = { amber: 'Amber', blue: 'Blue', red: 'Red', green: 'Green', purple: 'Purple', teal: 'Teal', pink: 'Pink', grey: 'Grey' } as const
type Colour = keyof typeof colours
/** The Owner's colour for the widget's metric, read with `tone(setting(settings, 'colour'))`. */
export const colourSetting = (initial: Colour) =>
  choiceSetting<Colour>('Colour', initial, (Object.keys(colours) as Colour[]).map(value => ({ value, label: colours[value] })))

/**
 * `rail`: the grey under a value (white 8 % on the dark tile, ink 7 % on the light one, as solid colours). `alert`: a row
 * or count that needs attention. `ink`: the primary text colour, for numbers drawn inside a scene.
 */
export const readingPalette = {
  rail: { light: '#dbdbd8', dark: '#313236' },
  alert: { light: '#e0364a', dark: '#ff5c6c' },
  ink: { light: '#101214', dark: '#fafafc' },
}
