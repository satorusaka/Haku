import {
  add, background, button, cell, clip, coalesce, disc, div, fixed, flex, grid, group, icon, input, line, mapClamp,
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
      const targetY = mapClamp(coalesce(control.draft, control.target), 0, 100, height, 0)
      const drawing = scene('fill', [
        group([
          // Slats keep v2's 8-unit pitch (6 slat, 2 gap), so a taller tile shows more of them.
          group([repeat({ count: add(div(height, pitch), 1), max: 120 },
            i => rect(0, mul(i, pitch), sceneSize.width, mul(6, sceneSize.unit), 'accent'))], { opacity: .24 }),
          rect(0, sub(closedHeight, 1.3), sceneSize.width, 1.3, 'accent'),
        ], { clip: 'closed' }),
        line(0, targetY, sceneSize.width, targetY, 1.5, 'accent'),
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

export default widget('demo.blind', '1.2.0', 'Blind', [cover], {
  '2x2': layout,
  '2x4': layout,
}, settings)
