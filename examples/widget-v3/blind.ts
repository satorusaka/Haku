import {
  background, button, cell, clip, coalesce, disc, fixed, flex, grid, group, icon, input, line, mapClamp,
  modify, mul, overlay, padding, range, rect, repeat, scene, setting, stack, sub, text, textSetting, value, when, widget,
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

function blindTrack(height: number) {
  return range(position, cover.action('setPosition'), {
    label: 'Open percentage', arg: 'position', min: 0, max: 100, step: 1,
    axis: 'vertical', drag: 'absolute', track: 'none',
    style: control => {
      const closedHeight = mapClamp(control.actual, 0, 100, height, 0)
      const targetY = mapClamp(coalesce(control.draft, control.target), 0, 100, height, 0)
      const drawing = scene([100, height], [
        group([
          group([repeat(10, i => rect(0, mul(i, height / 10), 100, height * .08, 'accent'))], { opacity: .24 }),
          rect(0, sub(closedHeight, 1.3), 100, 1.3, 'accent'),
        ], { clip: 'closed' }),
        line(0, targetY, 100, targetY, 1.5, 'accent'),
      ], {
        equivalent: control.actual, unit: '%', fallback: 'Position unavailable',
        clips: { closed: { type: 'rect', x: 0, y: 0, width: 100, height: closedHeight } },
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
}

// Logical heights follow the reference pitch below the separate Stop header.
const layout = (height: number) => ({
  padding: 0,
  root: grid([flex()], [fixed(60), flex()], [cell(1, 1, header), cell(2, 1, blindTrack(height))]),
})

export default widget('demo.blind', '1.0.0', 'Blind', [cover], {
  '2x2': layout(58),
  '2x4': layout(162),
}, settings)
