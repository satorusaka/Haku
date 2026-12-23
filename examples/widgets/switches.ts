// Switch and Icon switch (HAK-291): v2's switch templates (ADR-033). Both take control.power.v1 and switch on a
// tap anywhere. Switch lights its tile while on (1×1 circle, 2×1 pill, 2×2 tile); Icon switch keeps the surface and
// lights its icon chip instead, for things that don't suit a lit tile, such as a lock. The Owner names it and picks its
// icon. Bound to a group (ADR-033 amendment, groups) a tap switches the whole group, a group partly on is half lit and
// reads "2 of 4 on", and a long press opens a drawer with each member as a switch. Other switches have no drawer.
import { capsule, disc, drawer, icon, iconSetting, input, lit, section, setting, stack, status, text, textSetting, toggle, togglesRow, value, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'

// v2's compact named control: shallow block insets leave room for two name lines and the state.
const named = { padding: { vertical: 6, start: 16, end: 12 } }

type IconName = Parameters<typeof iconSetting>[1]
type Fields = { field: (name: string) => WidgetRef }

/** Text in the secondary ink, as v2's state labels. */
export const secondary = (copy: string | WidgetRef, size = 13): WidgetNode =>
  ({ ...text(copy, 'label', { size, weight: 'regular' }), level: 'secondary' }) as WidgetNode

/** The tile's last failed command in the host's words ("No reply"); the host leads it with a dot in its tone. */
export const failed = status('message')
export const noFailure: WidgetPredicate = { field: failed, present: false }
/** A state line's texts with a failed command in their place while there is one, as v2's (doc 27). */
export const withFailure = (...lines: WidgetNode[]): WidgetNode[] => [
  { ...secondary(failed), when: [{ field: failed, present: true }] },
  ...lines.map(line => ({ ...line, when: [noFailure, ...((line as { when?: WidgetPredicate[] }).when ?? [])] }) as WidgetNode),
]

/**
 * A group's state from its members report: `mixed` while some but not all are on, `whole` otherwise (also for a single
 * device, which reports no members), and the "2 of 4 on" count.
 */
export function groupState(source: Fields) {
  const on = source.field('members.on'), total = source.field('members.total')
  const mixed: WidgetPredicate[] = [{ field: on, above: 0 }, { field: on, below: total }]
  const whole: WidgetPredicate[] = [{ any: [{ field: on, above: 0, not: true }, { field: on, below: total, not: true }] }]
  const number = (ref: WidgetRef) => value(ref, { typography: { size: 13, weight: 'regular' } })
  const count: WidgetNode = stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, number(on), secondary('of'), number(total), secondary('on'))
  return { mixed, whole, count }
}

/** The name over its state line: On, Off, or a partly-on group's count, as v2's state line. */
export function nameBlock(name: WidgetRef, isOn: WidgetRef, group: ReturnType<typeof groupState>, size: number, words = { on: 'On', off: 'Off' }): WidgetNode {
  // v2 sets the name at 1.25 and its state at 16/13 leading; today's tighter lines take the 2 units back as a gap.
  return stack({ axis: 'vertical', align: 'start', gap: 2 },
    text(name, 'title', { size, weight: 'medium', lines: 2 }),
    ...withFailure(
      { ...group.count, when: [{ field: isOn, equals: true }, ...group.mixed] },
      { ...secondary(words.on), when: [{ field: isOn, equals: true }, ...group.whole] },
      { ...secondary(words.off), when: [{ field: isOn, equals: false }] },
    ),
  )
}

/** The members drawer of a group: each member as a switch, Show all past eight. It hides for a single device. */
export const membersSection = (source: Fields & { action: (name: string) => { input: string; name: string } }, label = 'Members') =>
  section(label, togglesRow(label, source.field('members.items'), source.action('setMemberPower'), {
    arg: 'isOn', itemLabel: item => item.label!, value: item => item.isOn!, args: item => ({ member: item.key! }),
  }))

export function switchWidget(key: string, title: string, glyph: IconName, chip: boolean) {
  const control = input('control', 'control.power.v1')
  const fields = control as unknown as Fields & { action: (name: string) => { input: string; name: string } }
  const settings = { label: textSetting('Name', 'Switch'), icon: iconSetting('Icon', glyph) }
  const isOn = fields.field('isOn')
  const name = setting(settings, 'label')
  const pick = setting(settings, 'icon')
  const group = groupState(fields)
  // Switch lights its tile; Icon switch lights its chip, a 40-unit disc holding a 20-unit glyph.
  // As v2, a lit glyph takes its filled form where it has one.
  const glyph24 = (): WidgetNode => chip ? disc(icon(pick, undefined, 20, isOn), isOn) : icon(pick, undefined, 24, isOn)
  const face = (content: WidgetNode) => toggle(isOn, fields.action('setPower'), { label: title, arg: 'isOn', plain: true, style: () => content })
  const tile = (root: WidgetNode, round: boolean, wide = false) => {
    const layout = round ? capsule(root, wide ? named : {}) : { root }
    return chip ? layout : lit(layout, { when: [{ field: isOn, equals: true }], mixed: group.mixed })
  }
  return widget(key, '1.0.0', title, [control], {
    '1x1': tile(face(glyph24()), true),
    '2x1..4x1': tile(face(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
      glyph24(), nameBlock(name, isOn, group, 14))), true, true),
    '2x2': tile(face(stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
      glyph24(), nameBlock(name, isOn, group, 16))), false),
  }, settings, undefined, drawer([membersSection(fields)], name))
}
