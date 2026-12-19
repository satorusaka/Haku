import {
  add, button, disc, div, group, icon, input, line, mapClamp,
  bleed, frame, modify, mul, overlay, padding, range, rect, repeat, scene, sceneSize, setting, stack, sub, text, textSetting, value, when, widget, preview,
} from '@haku/sdk/v3'
import { moment } from './samples.ts'

const cover = input('cover', 'cover.position.v1')
const position = cover.field('position')
const state = cover.field('state')
const settings = { label: textSetting('Name', 'Blind') }
const status = [
  ['opening', 'Opening'], ['closing', 'Closing'], ['open', 'Open'], ['closed', 'Closed'],
] as const

// The cover is travelling while it reports a state other than open or closed.
const travelling = [
  { field: state, present: true },
  { field: state, equals: 'open', not: true },
  { field: state, equals: 'closed', not: true },
] as const
// v2's Stop chip: a 40-unit lit disc, 14 units in from the top-trailing corner, only while the cover travels.
const stop = when(modify(button(undefined, cover.action('stop'), {
  label: 'Stop', emphasis: 'accent', style: () => disc(icon('stop', undefined, 20, true)),
}), padding(14)),
  { field: cover.field('supports.stop'), equals: true },
  ...travelling,
)
// The name wraps to two lines (Jimmy, 16 Dec 2026; v2 kept one). While the Stop chip shows it keeps one line and ends
// 48 units sooner, so the chip never covers it and no word breaks beside it, as v2.
const stopShown = [{ field: cover.field('supports.stop'), equals: true }, ...travelling] as const
const title = stack({ axis: 'vertical', align: 'stretch', gap: 0 },
  { ...text(setting(settings, 'label'), 'title', { size: 16, weight: 'medium', lines: 2 }), when: [{ any: [
    { field: cover.field('supports.stop'), equals: true, not: true },
    { field: state, present: false }, { field: state, equals: 'open' }, { field: state, equals: 'closed' },
  ] }] },
  when(stack({ axis: 'horizontal', align: 'start' },
    text(setting(settings, 'label'), 'title', { size: 16, weight: 'medium', lines: 1 }),
    modify(text(' ', 'label'), frame({ width: 48 })),
  ), ...stopShown),
)

const blindTrack = (() => {
  const height = sceneSize.height
  const pitch = mul(8, sceneSize.unit)
  return range(position, cover.action('setPosition'), {
    label: 'Open percentage', arg: 'position', min: 0, max: 100, step: 1,
    axis: 'vertical', drag: 'absolute', track: 'none',
    style: control => {
      const closedHeight = mapClamp(control.actual, 0, 100, height, 0)
      const targetY = mapClamp(control.target, 0, 100, height, 0)
      const aimY = mapClamp(control.draft, 0, 100, height, 0)
      const unit = sceneSize.unit
      const drawing = scene('fill', [
        group([
          // v2 slats: a faint closed area with strong slats at an 8-unit pitch (6 slat, 2 gap).
          rect(0, 0, sceneSize.width, height, 'levelFaint'),
          repeat({ count: add(div(height, pitch), 1), max: 120 },
            i => rect(0, mul(i, pitch), sceneSize.width, mul(6, unit), 'levelStrong')),
          rect(0, sub(closedHeight, mul(2, unit)), sceneSize.width, mul(2, unit), 'level', unit),
        ], { clip: 'closed' }),
        // Where the blind is headed after release: dashed and dimmer. Under the finger: solid and bright.
        // Neither glides: on release the target lands under the line the finger left, which is already where the eye is.
        group([line(0, targetY, sceneSize.width, targetY, mul(2, unit), 'level', { cap: 'butt', dash: [mul(4, unit), mul(4, unit)] })], { opacity: .6 }),
        line(0, aimY, sceneSize.width, aimY, mul(2, unit), 'level', { cap: 'butt' }),
      ], {
        equivalent: control.actual, unit: '%', fallback: 'Position unavailable',
        clips: { closed: { type: 'rect', x: 0, y: 0, width: sceneSize.width, height: closedHeight } },
      })
      const readout = stack({ axis: 'vertical', align: 'start', gap: 0 },
        value(control.actual, { unit: '%', digits: 0, fallback: '—', typography: { size: 40, weight: 'thin' } }),
        ...status.map(([reported, label]) => when(text(label, 'label', { size: 13, weight: 'regular' }),
          { field: state, equals: reported }, { field: control.actual, present: true },
        )),
        when(text('No position', 'label', { size: 11, weight: 'regular' }),
          { field: control.actual, present: false },
        ),
      )
      // v2 layout: slats hang from the tile top under the title; the readout sits bottom-leading.
      return modify(drawing, overlay(title, 'topStart', 14), overlay(readout, 'bottomStart', 14))
    },
    chip: stop,
    // Stopping (here or at the wall switch) drops the dashed target, as in v2.
    travel: [...travelling],
  })
})()

// One declaration for every size from 2×2 to 3×6 (doc 36): the control is the whole tile and the fill scene draws in every pixel of it.
const layout = modify(blindTrack, bleed('all'))

const base = widget('demo.blind', '1.5.0', 'Blind', [cover], {
  '2x2..3x6': layout,
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Bedroom' }, reports: { cover: { state: 'open', position: 60, since: null, deviceClass: 'blind', supports: { open: true, close: true, stop: true, position: true } } } })
