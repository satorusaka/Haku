import {
  add, background, button, cell, clip, disc, div, fixed, flex, grid, group, icon, input, line, mapClamp,
  modify, mul, overlay, padding, range, rect, repeat, scene, sceneSize, setting, stack, sub, text, textSetting, value, when, widget,
} from '@haku/sdk/v3'

const cover = input('cover', 'cover.position.v1')
const position = cover.field('position')
const state = cover.field('state')
const settings = { label: textSetting('Name', 'Blind') }
const status = [
  ['opening', 'Opening'], ['closing', 'Closing'], ['open', 'Open'], ['closed', 'Closed'],
] as const

const stop = when(modify(button(undefined, cover.action('stop'), {
  label: 'Stop', emphasis: 'accent', style: () => disc(icon('stop', undefined, 20, true)),
}), padding(10)),
  { field: cover.field('supports.stop'), equals: true },
  { field: state, present: true },
  { field: state, equals: 'open', not: true },
  { field: state, equals: 'closed', not: true },
)
const header = stack({ axis: 'horizontal', justify: 'between', align: 'center', gap: 0 },
  modify(text(setting(settings, 'label'), 'title', { size: 16, weight: 'medium' }), padding(14)),
  stop,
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
        when(text('No position', 'label', { size: 12, weight: 'regular' }),
          { field: control.actual, present: false },
        ),
      )
      return modify(drawing, overlay(modify(readout, padding(2), background('surface'), clip(4)), 'bottomStart', 12))
    },
  })
})()

// One declaration for both footprints: the fill scene draws in the pixels it receives below the Stop header.
const layout = {
  padding: 0,
  root: grid([flex()], [fixed(60), flex()], [cell(1, 1, header), cell(2, 1, blindTrack)]),
}

export default widget('demo.blind', '1.3.0', 'Blind', [cover], {
  '2x2': layout,
  '2x4': layout,
}, settings)
