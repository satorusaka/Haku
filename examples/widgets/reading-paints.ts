// Shared by the chart built-ins of HAK-490 (gauge, parts, category bars, columns): the neutral paints the mocks draw
// with. One colour per metric: the Owner picks it with the widget's colour setting, which paints every `accent` scene and
// chart mark. Tracks are a neutral grey (not the key colour's tint), so the grey track runs the whole arc or bar and the
// value is drawn over it.
/**
 * `rail`: the grey under a value (white 8 % on the dark tile, ink 7 % on the light one, as solid colours). `alert`: a row
 * or count that needs attention. `ink`: the primary text colour, for numbers drawn inside a scene.
 */
export const readingPalette = {
  rail: { light: '#dbdbd8', dark: '#313236' },
  alert: { light: '#e0364a', dark: '#ff5c6c' },
  ink: { light: '#101214', dark: '#fafafc' },
}
