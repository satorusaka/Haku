import { clock, hourCycleSetting, icon, level, row, scene, sceneText, slot, slotDeclaration, stack, text, textSetting, widget } from '@haku/sdk/v3'

// Typography clock (Milestone 6, doc 29, round 1 option B): hours in primary ink and minutes in the key colour, set in
// Google Sans Flex Heavy at a condensed width, large enough to read across a room. A Full Page widget that, set as Home, also serves
// as the screen saver. No seconds, so the face redraws once a minute. Portrait stacks hours over minutes.
//
// The numerals are scene text: the scene scales to the page, so the type grows with the display instead of stopping at
// the text size cap. The viewBoxes below are in the same units as the font size, so the proportions match the mock.
const numerals = { weight: 860, width: 40 } as const
const hours = (at: [number, number], size: number, anchor: 'middle' | 'end') =>
  sceneText(at, clock.hours, size, 'ink', { ...numerals, anchor })
const minutes = (at: [number, number], size: number, anchor: 'middle' | 'start') =>
  sceneText(at, clock.minutes, size, 'accent', { ...numerals, anchor })

const time = (width: number, height: number, marks: ReturnType<typeof sceneText>[]) =>
  stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true },
    scene([width, height], marks, { equivalent: clock.shortTime, cadence: 'minute' }))

// Landscape: the two pairs side by side with a 76-unit gap, on a 460-unit body.
const landscape = time(1000, 440, [hours([462, 220], 460, 'end'), minutes([538, 220], 460, 'start')])
// Portrait: hours over minutes, on a 470-unit body with the lines nearly touching.
const portrait = time(560, 840, [hours([280, 225], 470, 'middle'), minutes([280, 615], 470, 'middle')])

// Slots draw the complication in the face's quiet type: the date in mono capitals, the inline one as icon, text and
// label, so the numerals stay the only loud thing on the page.
const caption = { family: 'mono', size: 16, transform: 'uppercase', tracking: 'wide' } as const
const top = slot('top', c => row(text(c.text, 'caption', caption), level(text(c.label, 'caption', caption), 'tertiary')))
const bottom = slot('bottom', c => row(icon(c.icon, undefined, 28), text(c.text, 'body', { size: 24 }),
  level(text(c.label, 'caption', caption), 'tertiary')))

const page = (face: ReturnType<typeof time>) =>
  stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true, gap: 16 }, top, face, bottom)

export default widget('demo.typography-clock', '1.0.0', 'Typography clock', [], {
  'page/landscape': { padding: 'loose', root: page(landscape) },
  'page/portrait': { padding: 'loose', root: page(portrait) },
}, { label: textSetting('Name', 'Typography clock'), hourCycle: hourCycleSetting() }, {
  // Hours stay white on dark and ink on light, whatever the key colour; minutes take the key colour.
  ink: { light: '#16171a', dark: '#f5f5f3' },
}, undefined, {
  top: slotDeclaration(['text'], { lines: 1 }),
  bottom: slotDeclaration(['inline', 'text'], { lines: 1 }),
})
