// The More drawer's rows (HAK-143). The widget says what each row is; these draw it in the SPEC-01 treatment: a
// recessed track with a raised thumb for a short choice, a raised select row with a next-page keycap for a long one,
// keycaps for a stepper and a switch drawn as its glyph for a toggle. Each row sends its change at once, as the tile does.
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { V2Drawer, V2DrawerChoice, V2DrawerRow } from '@haku/contracts'
import { feedbackFor, feedbackKey, statusTone } from '../index.tsx'
import { display, evaluate, truthy } from './expressions.ts'
import { useHoldRepeat } from './hold-repeat.ts'
import { namedIcons } from './icons.ts'
import { Icon } from './primitives.tsx'
import { clamp, decimals, fixed, isNumber, useHeld, useRangeGesture } from './range-gesture.ts'
import { RangeTrack } from './range-track.tsx'
import { warmthGradient } from './style.ts'
import { choiceNode, choiceSegments, Segmented, type Segment } from './segmented.tsx'
import { available, controlArgument, StatusMark, Transition, type Context } from './widget.tsx'

/** A short choice draws as a segmented track; past this many options it is a select row with a list page. */
export const trackLimit = 5
/** A stepper row sends one command this long after the last change, so a run of taps is one request. */
const stepperDebounceMs = 500

type Choice = { kind: 'choice'; row: V2DrawerChoice; options: Segment[]; path: string; section?: string }
export type VisibleRow = Choice
  | { kind: 'pair'; halves: [Choice, Choice]; path: string }
  | { kind: 'stepper'; row: Extract<V2DrawerRow, { kind: 'stepper' }>; path: string }
  | { kind: 'toggle'; row: Extract<V2DrawerRow, { kind: 'toggle' }>; path: string }
  | { kind: 'level'; row: Extract<V2DrawerRow, { kind: 'level' }>; path: string }
export type VisibleSection = { label?: string; rows: VisibleRow[] }

const shown = (when: V2DrawerRow['when'], context: Context) => when === undefined || truthy(evaluate(when, context.scope))
/**
 * A row hides when the unit doesn't take its action, as a tile control does. Only a ready input says so: while the
 * device is stale or the display offline no actions are reported, and the row stays, disabled, rather than vanishing.
 * Without a display to send to it still draws.
 */
const offered = (row: { input: string; action: string }, context: Context) =>
  !!controlArgument(context, row.input, row.action) && (!context.onIntent || context.scope.inputs[row.input]?.availability !== 'ready'
    || available(context, row.input, row.action))

/**
 * What the drawer shows now: sections and rows whose `when` holds, choices with at least one option, and actions the
 * unit takes. A pair with one half left draws that half as a full-width choice; a section with no rows hides.
 */
export function visibleDrawer(drawer: V2Drawer, context: Context): VisibleSection[] {
  const choice = (row: V2DrawerChoice, path: string, section?: string): Choice | undefined => {
    if (!shown(row.when, context) || !offered(row, context)) return undefined
    const options = choiceSegments(row, context)
    return options.length ? { kind: 'choice', row, options, path, ...(section === undefined ? {} : { section }) } : undefined
  }
  return drawer.sections.flatMap((section, s) => {
    if (section.when !== undefined && !truthy(evaluate(section.when, context.scope))) return []
    const rows = section.rows.flatMap((row, r): VisibleRow[] => {
      const path = `drawer.${s}.${r}`
      if (!shown(row.when, context)) return []
      switch (row.kind) {
        case 'choice': { const item = choice(row, path, section.label); return item ? [item] : [] }
        case 'pair': {
          const halves = row.rows.map((half, i) => choice(half, `${path}.${i}`, section.label))
          const [first, second] = halves
          if (first && second) return [{ kind: 'pair', halves: [first, second], path }]
          return first ? [first] : second ? [second] : []
        }
        case 'stepper': case 'toggle': case 'level':
          return offered(row, context) ? [{ kind: row.kind, row, path } as VisibleRow] : []
      }
    })
    return rows.length ? [{ ...(section.label === undefined ? {} : { label: section.label }), rows }] : []
  })
}

const ready = (context: Context, input: string) => !!context.onIntent && context.scope.inputs[input]?.availability === 'ready'

/** The failure of a row's own command, if its last one failed, as the tile marks its status. */
function RowStatus({ context, input, action }: { context: Context; input: string; action: string }) {
  const failure = context.feedback?.failures?.[feedbackKey(input, action)]
  if (!failure) return null
  return <StatusMark className="hd-light-status hd2-drawer-status" note={failure.message} tone={statusTone(failure.message, { message: failure.message, tone: failure.tone })} />
}

/** The label a choice shows for its current value: the option's own, or the value as the device gives it. */
export function currentLabel(choice: Choice, current: unknown) {
  return choice.options.find(option => option.value === current)?.label ?? (current === null || current === undefined ? '—' : display(current))
}

/** A short choice: a recessed track with a raised thumb, each option its icon over its label, sent at once. */
function ChoiceTrack({ choice, context }: { choice: Choice; context: Context }) {
  const { row } = choice
  return <div className="hd2-drawer-row" data-row="choice" data-look="track">
    {/* The section label names a row that is its section's only subject (Mode under MODE); otherwise the row says its own. */}
    {row.label !== choice.section && <span className="hd2-drawer-caption" aria-hidden>{row.label}</span>}
    <Segmented node={{ ...choiceNode(row, trackLimit), show: 'both' }} context={context} path={choice.path} common={{}} label={row.label} track />
    <RowStatus context={context} input={row.input} action={row.action} />
  </div>
}

/** A long choice, or half of a pair: a raised select row with its current value and a next-page keycap. */
export function SelectRow({ choice, context, onOpen, half }: { choice: Choice; context: Context; onOpen: (path: string) => void; half?: boolean }) {
  const { row } = choice
  const reported = evaluate(row.value, context.scope)
  const value = currentLabel(choice, reported)
  const body = <button type="button" className="hd2-drawer-select" aria-label={`${row.label}: ${value}`} disabled={!ready(context, row.input)}
    onClick={() => onOpen(choice.path)}>
    <span className="hd2-drawer-select-text">
      {/* As on the track: a full-width row that is its section's only subject lets the section label name it. */}
      {(half || row.label !== choice.section) && <span className="hd2-drawer-caption">{row.label}</span>}
      <span className="hd2-drawer-select-value">{value}</span>
    </span>
    <span className="hd2-drawer-key" data-icon="chevron-right" aria-hidden><Icon data={namedIcons['chevron-right']} /></span>
  </button>
  return <div className="hd2-drawer-row" data-row={half ? 'half' : 'choice'} data-look="select">
    {body}
    <RowStatus context={context} input={row.input} action={row.action} />
  </div>
}

function StepperRow({ row, context }: { row: Extract<V2DrawerRow, { kind: 'stepper' }>; context: Context }) {
  const bound = (expr: V2DrawerRow['when']) => { const value = expr === undefined ? undefined : evaluate(expr, context.scope); return isNumber(value) ? value : undefined }
  const min = Math.max(row.min, bound(row.limits?.min) ?? row.min)
  const max = Math.min(row.max, bound(row.limits?.max) ?? row.max)
  const size = bound(row.limits?.step) ?? row.step
  const reported = evaluate(row.value, context.scope)
  const known = isNumber(reported)
  const held = useHeld(reported, feedbackFor(context.feedback, row.input, row.action))
  const value = held.value ?? (known ? reported : min)
  const latest = useRef(value)
  latest.current = value
  const arg = controlArgument(context, row.input, row.action)
  const live = ready(context, row.input) && !!arg
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined)
  const commit = useRef(() => {})
  // A change still waiting when the row goes away (the drawer closes, a list page opens) is sent, not lost.
  useEffect(() => () => { if (debounce.current !== undefined) { clearTimeout(debounce.current); commit.current() } }, [])
  commit.current = () => {
    const next = latest.current
    if (!live || next === reported) return
    held.sent(next)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: row.input, action: row.action, args: { [arg!]: next } })
  }
  const keys = useHoldRepeat(direction => {
    if (!live || (!known && held.value === null)) return
    const next = fixed(clamp(latest.current + direction * size, min, max), size)
    if (next === latest.current) return
    latest.current = next
    held.hold(next)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => { debounce.current = undefined; commit.current() }, stepperDebounceMs)
  })
  const text = known || held.value !== null ? new Intl.NumberFormat(context.scope.locale, {
    minimumFractionDigits: decimals(size), maximumFractionDigits: decimals(size) }).format(value) + (row.unit ?? '') : '—'
  const key = (direction: 1 | -1) => <button type="button" className="hd2-drawer-key" aria-label={`${direction > 0 ? 'Increase' : 'Decrease'} ${row.label}`}
    disabled={!live || (direction > 0 ? value >= max : value <= min)} data-long-press="off" {...keys(direction)}>
    <Icon data={direction > 0 ? namedIcons.plus : namedIcons.minus} />
  </button>
  return <div className="hd2-drawer-row" data-row="stepper">
    <span className="hd2-drawer-label">{row.label}</span>
    <span className="hd2-drawer-stepper" role="group" aria-label={row.label}>
      {key(-1)}
      <span className="hd2-drawer-stepper-value" role="status"><Transition kind="numberRoll" value={text}>{text}</Transition></span>
      {key(1)}
    </span>
    <RowStatus context={context} input={row.input} action={row.action} />
  </div>
}

function ToggleRow({ row, context }: { row: Extract<V2DrawerRow, { kind: 'toggle' }>; context: Context }) {
  const own = feedbackFor(context.feedback, row.input, row.action)
  const asked = own?.intents ? Object.values(own.intents)[0]?.args : undefined
  const arg = controlArgument(context, row.input, row.action)
  const reported = truthy(evaluate(row.value, context.scope))
  const isOn = asked && arg && typeof asked[arg] === 'boolean' ? asked[arg] as boolean : reported
  const live = ready(context, row.input) && !!arg
  return <div className="hd2-drawer-row" data-row="toggle">
    <span className="hd2-drawer-label">{row.label}</span>
    <button type="button" role="switch" className="hd2-drawer-switch" aria-label={row.label} aria-checked={isOn} disabled={!live}
      onClick={() => { if (live) context.onIntent?.({ instanceId: context.widget.id, inputKey: row.input, action: row.action, args: { [arg!]: !isOn } }) }}>
      <Icon data={namedIcons[row.icon ?? 'power']} weight={isOn ? 'fill' : 'regular'} />
    </button>
    <RowStatus context={context} input={row.input} action={row.action} />
  </div>
}

/** Keys a level row answers: arrows step, Page Up and Page Down step by ten. */
const levelKeys: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }

/**
 * A level on a groove (ADR-039 amendment, lights): a light's brightness, or its warmth on a warm-to-cool track. A tap
 * sets the value at that point and a drag follows the finger; a light follows the finger while dragging (throttled),
 * and the released value goes out once. The reading beside the label shows the value under the finger.
 */
function LevelRow({ row, context }: { row: Extract<V2DrawerRow, { kind: 'level' }>; context: Context }) {
  const bound = (expr: V2DrawerRow['when']) => { const value = expr === undefined ? undefined : evaluate(expr, context.scope); return isNumber(value) ? value : undefined }
  const min = Math.max(row.min, bound(row.limits?.min) ?? row.min)
  const max = Math.min(row.max, bound(row.limits?.max) ?? row.max)
  const reported = evaluate(row.value, context.scope)
  const known = isNumber(reported)
  const arg = controlArgument(context, row.input, row.action)
  const live = ready(context, row.input) && !!arg
  const range = useRangeGesture({
    reported, min, max: max > min ? max : min + row.step, step: row.step, mode: 'absolute', interactive: live, ready: live, canSend: !!arg,
    live: context.manifest.inputs[row.input]?.capability.startsWith('light.') ?? false, feedback: feedbackFor(context.feedback, row.input, row.action),
    onSend: next => context.onIntent?.({ instanceId: context.widget.id, inputKey: row.input, action: row.action, args: { [arg!]: next } }),
  })
  const shown = fixed(range.value, row.step)
  const text = known || range.held !== null || range.dragging !== null ? new Intl.NumberFormat(context.scope.locale, {
    maximumFractionDigits: decimals(row.step) }).format(shown) + (row.unit ?? '') : '—'
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps = levelKeys[event.key]
    const to = event.key === 'Home' ? min : event.key === 'End' ? max : undefined
    if (steps === undefined && to === undefined) return
    event.preventDefault()
    if (to !== undefined) range.setTo(to)
    else range.stepBy(steps!)
  }
  const gradient = row.gradient === 'warmth' ? warmthGradient(min, max) : undefined
  return <div className="hd2-drawer-row" data-row="level">
    <span className="hd2-drawer-level-head">
      <span className="hd2-drawer-label">{row.label}</span>
      <span className="hd2-drawer-level-value" aria-hidden><Transition kind="numberRoll" value={text}>{text}</Transition></span>
    </span>
    <div className="hd2-drawer-level" role="slider" tabIndex={live ? 0 : undefined} aria-label={row.label} aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={known ? shown : undefined} aria-valuetext={known ? text : 'Unknown'} aria-disabled={!live || undefined} data-long-press="off"
      onKeyDown={onKeyDown} {...range.handlers}>
      <RangeTrack fraction={range.fraction} style="groove" state={!known && range.dragging === null ? 'unknown' : range.dragging !== null ? 'active' : live ? 'rest' : 'disabled'}
        gradient={gradient} />
    </div>
    <RowStatus context={context} input={row.input} action={row.action} />
  </div>
}

/** The drawer's root page: each section with its label, then its rows. */
export function DrawerRows({ sections, context, onOpen }: { sections: VisibleSection[]; context: Context; onOpen: (path: string) => void }): ReactNode {
  return sections.map((section, s) => <section key={s} className="hd2-drawer-section" aria-label={section.label}>
    {section.label && <h3 className="hd2-drawer-section-label">{section.label}</h3>}
    {section.rows.map(item => {
      switch (item.kind) {
        case 'choice':
          return item.options.length <= trackLimit
            ? <ChoiceTrack key={item.path} choice={item} context={context} />
            : <SelectRow key={item.path} choice={item} context={context} onOpen={onOpen} />
        case 'pair':
          return <div key={item.path} className="hd2-drawer-pair">
            {item.halves.map(half => <SelectRow key={half.path} choice={half} context={context} onOpen={onOpen} half />)}
          </div>
        case 'stepper': return <StepperRow key={item.path} row={item.row} context={context} />
        case 'toggle': return <ToggleRow key={item.path} row={item.row} context={context} />
        case 'level': return <LevelRow key={item.path} row={item.row} context={context} />
      }
    })}
  </section>)
}

/** The visible choice at `path`, if it is still there (a list page closes when its row goes away). */
export function findChoice(sections: VisibleSection[], path: string): Choice | undefined {
  for (const section of sections) for (const item of section.rows) {
    if (item.kind === 'choice' && item.path === path) return item
    if (item.kind === 'pair') for (const half of item.halves) if (half.path === path) return half
  }
  return undefined
}

