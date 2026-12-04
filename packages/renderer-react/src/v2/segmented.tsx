// The segmented control (HAK-142): one option from a list, each a flush segment with the current one lit. A tap sends
// the option as the action's text argument; the tapped segment lights at once and stays lit until the device settles it.
import { useRef, useState, type KeyboardEvent } from 'react'
import type { V2WidgetNode } from '@haku/contracts'
import { evaluate, repeatEntries } from './expressions.ts'
import { namedIcons } from './icons.ts'
import { optionLabel } from './list-stepper.ts'
import { Icon } from './primitives.tsx'
import { controlLabel, useHeld, useTap } from './surface-control.tsx'
import { available, controlArgument, type Context } from './widget.tsx'

type Node = Extract<V2WidgetNode, { type: 'segmented' }>
type Segment = { value: string; label: string; icon?: string }

/**
 * The segments: the options that `where` keeps, up to `limit`, each with its label and icon. An icon is the Owner's
 * pick, then the device's (ADR-036), then the node's, then the fixed choice's; a label the device's, then the node's,
 * then the fixed choice's, then the option itself.
 */
function segments(node: Node, context: Context): Segment[] {
  const picked = pickedIcons(node, context)
  const reported = reportedNames(node, context)
  return repeatEntries({ items: node.options, where: node.where, limit: node.limit }, context.manifest, context.scope).flatMap(entry => {
    if (typeof entry.item !== 'string') return []
    const value = entry.item
    const label = reported.labels.get(value) ?? (node.labels && Object.hasOwn(node.labels, value) ? node.labels[value]!
      : entry.itemLabel ?? (node.case === 'original' ? value : optionLabel(value)))
    const icon = Object.hasOwn(picked, value) ? picked[value] : reported.icons.get(value)
      ?? (node.icons && Object.hasOwn(node.icons, value) ? node.icons[value] : entry.itemIcon)
    return [{ value, label, icon }]
  })
}

/**
 * The icons and names the bound input reports for its options (control.mode.v1's icons and labels, each in the order
 * of modes). Haku icon names only; anything of another shape is ignored.
 */
function reportedNames(node: Node, context: Context) {
  const report = context.scope.inputs[node.input]?.value as Record<string, unknown> | null | undefined
  const icons = new Map<string, string>()
  const labels = new Map<string, string>()
  const modes = report && Array.isArray(report.modes) ? report.modes : []
  const listed = (field: unknown) => Array.isArray(field) ? field : []
  modes.forEach((mode, index) => {
    if (typeof mode !== 'string') return
    const icon = listed(report?.icons)[index]
    const label = listed(report?.labels)[index]
    if (typeof icon === 'string' && Object.hasOwn(namedIcons, icon)) icons.set(mode, icon)
    if (typeof label === 'string' && label.trim()) labels.set(mode, label)
  })
  return { icons, labels }
}

/** The icons the Owner picked per option in the node's optionIcons setting (HAK-151): Haku icon names only. */
function pickedIcons(node: Node, context: Context): Record<string, string> {
  const saved = node.iconSetting === undefined ? undefined : context.scope.settings[node.iconSetting]
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).filter(([, name]) => typeof name === 'string' && Object.hasOwn(namedIcons, name)))
}

export function Segmented({ node, context, path, common }: { node: Node; context: Context; path: string; common: Record<string, unknown> }) {
  const reported = evaluate(node.value, context.scope)
  const held = useHeld<string>(reported, context.feedback)
  const current = held.value ?? reported
  const arg = controlArgument(context, node.input, node.action)
  const options = segments(node, context)
  const selected = options.findIndex(option => option.value === current)
  const [focused, setFocused] = useState<number | null>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  // Like a button: without a display to send to (a Studio preview, a display still connecting) the segments still draw,
  // lit and inert, so the layout matches the device. Only a unit that doesn't take the action hides them.
  if (context.onIntent && (!arg || !available(context, node.input, node.action))) return null
  const ready = !!context.onIntent && !!arg && context.scope.inputs[node.input]?.availability === 'ready'
  const show = node.show ?? 'label'
  const tabStop = focused ?? (selected >= 0 ? selected : 0)

  const choose = (option: Segment) => {
    if (!ready || option.value === current) return
    held.hold(option.value)
    held.sent(option.value)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg!]: option.value } })
  }
  const keyDown = (event: KeyboardEvent, index: number) => {
    const last = options.length - 1
    const next = ({ ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: last } as Record<string, number>)[event.key]
    if (next !== undefined) {
      event.preventDefault()
      const to = Math.min(last, Math.max(0, next))
      setFocused(to)
      buttons.current[to]?.focus()
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      choose(options[index]!)
    }
  }

  return <div key={path} {...common} className="hd2-segmented" role="radiogroup" aria-label={controlLabel(context)} data-path={path}>
    {options.map((option, index) => <SegmentButton key={option.value} option={option} show={show} lit={index === selected} ready={ready}
      tabIndex={index === tabStop ? 0 : -1} buttonRef={element => { buttons.current[index] = element }}
      onChoose={() => choose(option)} onKeyDown={event => keyDown(event, index)} onFocus={() => setFocused(index)} />)}
  </div>
}

function SegmentButton({ option, show, lit, ready, tabIndex, buttonRef, onChoose, onKeyDown, onFocus }: {
  option: Segment; show: 'label' | 'icon' | 'both'; lit: boolean; ready: boolean; tabIndex: number
  buttonRef: (element: HTMLButtonElement | null) => void; onChoose: () => void; onKeyDown: (event: KeyboardEvent) => void; onFocus: () => void
}) {
  // Taps only: a drag that starts on a segment pages the display instead (ADR-032).
  const tap = useTap(onChoose)
  const icon = show !== 'label' && option.icon ? namedIcons[option.icon as keyof typeof namedIcons] : undefined
  // Icon only, but without an icon to draw: the label stands in, so no segment is blank.
  const label = show === 'both' || !icon
  return <button ref={buttonRef} type="button" role="radio" className="hd2-segment" aria-checked={lit} data-lit={lit || undefined}
    data-show={icon ? show : 'label'} aria-label={label ? undefined : option.label} aria-disabled={!ready || undefined} tabIndex={tabIndex}
    onKeyDown={onKeyDown} onFocus={onFocus} {...tap}>
    {icon && <Icon data={icon} />}
    {label && <span className="hd2-segment-label">{option.label}</span>}
  </button>
}
