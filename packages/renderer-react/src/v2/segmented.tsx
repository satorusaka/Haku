// The segmented control (HAK-142): one option from a list, each a flush segment with the current one lit. A tap sends
// the option as the action's text argument; the tapped segment lights at once and stays lit until the device settles it.
import { useRef, useState, type KeyboardEvent } from 'react'
import { isSegmentedShowMode, segmentedRows, v2WidgetBudgets, type SegmentedShowMode, type V2DrawerChoice, type V2WidgetNode, type V2WidgetPackage } from '@haku/contracts'
import { evaluate, repeatEntries, type Scope } from './expressions.ts'
import { namedIcons } from './icons.ts'
import { optionLabel } from './list-stepper.ts'
import { Icon } from './primitives.tsx'
import { controlLabel, useTap } from './surface-control.tsx'
import { useHeld } from './range-gesture.ts'
import { available, controlArgument, type Context } from './widget.tsx'
import { feedbackFor } from '../index.tsx'

type Node = Extract<V2WidgetNode, { type: 'segmented' }>
export type Segment = { value: string; label: string; icon?: string }

function segmentedEntries(node: Node, manifest: Pick<V2WidgetPackage, 'settings'>, scope: Scope, limit: number) {
  return repeatEntries({ items: node.options, where: node.where, limit }, manifest, scope)
    .filter((entry): entry is typeof entry & { item: string } => typeof entry.item === 'string')
}

/** Eligible and visible choices use the same list, filter, and order as the display. */
export function segmentedOptionCounts(node: Node, manifest: Pick<V2WidgetPackage, 'settings'>, scope: Scope) {
  const eligible = segmentedEntries(node, manifest, scope, v2WidgetBudgets.maxRepeatItems).length
  return { eligible, visible: Math.min(eligible, node.limit) }
}

/**
 * The segments: the options that `where` keeps, up to `limit`, each with its label and icon. An icon is the Owner's
 * pick, then the device's (ADR-036), then the node's, then the fixed choice's; a label the device's, then the node's,
 * then the fixed choice's, then the option itself.
 */
function segments(node: Node, context: Context): Segment[] {
  const picked = pickedIcons(node, context)
  const reported = reportedNames(node, context)
  return segmentedEntries(node, context.manifest, context.scope, node.limit).map(entry => {
    const value = entry.item
    const label = reported.labels.get(value) ?? (node.labels && Object.hasOwn(node.labels, value) ? node.labels[value]!
      : entry.itemLabel ?? (node.case === 'original' ? value : optionLabel(value)))
    const icon = Object.hasOwn(picked, value) ? picked[value] : reported.icons.get(value)
      ?? (node.icons && Object.hasOwn(node.icons, value) ? node.icons[value] : entry.itemIcon)
    return { value, label, icon }
  })
}

/** A drawer choice (HAK-143) as a segmented control: the same options, labels and icons, `limit` of them. */
export function choiceNode(row: V2DrawerChoice, limit: number): Node {
  const { input, action, value, options, where, labels, icons, iconSetting } = row
  return { type: 'segmented', input, action, value, options, limit,
    ...(where === undefined ? {} : { where }), ...(labels ? { labels } : {}), ...(icons ? { icons } : {}), ...(iconSetting === undefined ? {} : { iconSetting }) }
}

/** Every option a drawer choice offers, each with its label and icon, as its segmented control would draw them. */
export function choiceSegments(row: V2DrawerChoice, context: Context): Segment[] {
  return segments(choiceNode(row, v2WidgetBudgets.maxRepeatItems), context)
}

/**
 * The icons and names the bound input reports for its options (control.mode.v1's icons and labels, keyed by the option).
 * Haku icon names only; anything of another shape is ignored.
 */
function reportedNames(node: Node, context: Context) {
  const report = context.scope.inputs[node.input]?.value as Record<string, unknown> | null | undefined
  const entries = (field: unknown) => field && typeof field === 'object' && !Array.isArray(field) ? Object.entries(field) : []
  const icons = new Map(entries(report?.icons).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Object.hasOwn(namedIcons, entry[1])))
  const labels = new Map(entries(report?.labels).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== ''))
  return { icons, labels }
}

/** The icons the Owner picked per option in the node's optionIcons setting (HAK-151): Haku icon names only. */
function pickedIcons(node: Node, context: Context): Record<string, string> {
  const saved = node.iconSetting === undefined ? undefined : context.scope.settings[node.iconSetting]
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).filter(([, name]) => typeof name === 'string' && Object.hasOwn(namedIcons, name)))
}

export function Segmented({ node, context, path, common, label }: { node: Node; context: Context; path: string; common: Record<string, unknown>; label?: string }) {
  const reported = evaluate(node.value, context.scope)
  const held = useHeld<string>(reported, feedbackFor(context.feedback, node.input, node.action))
  const current = held.value ?? reported
  const arg = controlArgument(context, node.input, node.action)
  const options = segments(node, context)
  const rows = segmentedRows(options.length, node.arrangement)
  const selected = options.findIndex(option => option.value === current)
  const [focused, setFocused] = useState<string | null>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  // Like a button: without a display to send to (a Studio preview, a display still connecting) the segments still draw,
  // lit and inert, so the layout matches the device. Only a unit that doesn't take the action hides them.
  const ready = !!context.onIntent && !!arg && context.scope.inputs[node.input]?.availability === 'ready'
  // A stale or offline input reports no actions; the segments stay, disabled, rather than vanishing.
  if (context.onIntent && (!arg || (ready && !available(context, node.input, node.action)))) return null
  const preference = node.showSetting === undefined ? undefined : context.scope.settings[node.showSetting]
  const show = isSegmentedShowMode(preference) ? preference : node.show ?? 'label'
  const focusedIndex = options.findIndex(option => option.value === focused)
  const tabStop = focusedIndex >= 0 ? focusedIndex : Math.max(0, selected)

  const choose = (option: Segment) => {
    if (!ready || option.value === current) return
    held.hold(option.value)
    held.sent(option.value)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg!]: option.value } })
  }
  const keyDown = (event: KeyboardEvent, index: number, row: number, start: number) => {
    const next = focusIndex(event.key, index, row, start, rows, options.length)
    if (next !== undefined) {
      event.preventDefault()
      buttons.current[next]?.focus()
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      choose(options[index]!)
    }
  }

  const drawRow = (row: number, start: number, count: number) => options.slice(start, start + count).map((option, col) => {
    const index = start + col
    return <SegmentButton key={option.value} option={option} show={show} lit={index === selected} ready={ready}
      tabIndex={index === tabStop ? 0 : -1} buttonRef={element => { buttons.current[index] = element }}
      onChoose={() => choose(option)} onKeyDown={event => keyDown(event, index, row, start)} onFocus={() => setFocused(option.value)} />
  })
  let start = 0
  return <div key={path} {...common} className="hd2-segmented" role="radiogroup" aria-label={label ?? controlLabel(context)} data-path={path}>
    {rows.length <= 1 ? drawRow(0, 0, options.length) : rows.map((count, row) => {
      const segments = drawRow(row, start, count)
      start += count
      return <div className="hd2-segment-row" key={row}>{segments}</div>
    })}
  </div>
}

function focusIndex(key: string, index: number, row: number, start: number, rows: readonly number[], total: number) {
  const count = rows[row]!
  switch (key) {
    case 'Home': return 0
    case 'End': return total - 1
    case 'ArrowLeft': return Math.max(start, index - 1)
    case 'ArrowRight': return Math.min(start + count - 1, index + 1)
    case 'ArrowUp':
    case 'ArrowDown': {
      const direction = key === 'ArrowUp' ? -1 : 1
      if (rows.length === 1) return Math.min(total - 1, Math.max(0, index + direction))
      const nextCount = rows[row + direction]
      if (nextCount === undefined) return index
      const nextStart = direction < 0 ? start - nextCount : start + count
      return nextStart + Math.floor((index - start + 0.5) * nextCount / count)
    }
  }
}

function SegmentButton({ option, show, lit, ready, tabIndex, buttonRef, onChoose, onKeyDown, onFocus }: {
  option: Segment; show: SegmentedShowMode; lit: boolean; ready: boolean; tabIndex: number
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
    {icon && <Icon data={icon} weight={lit ? "fill" : "regular"} />}
    {label && <span className="hd2-segment-label">{option.label}</span>}
  </button>
}
