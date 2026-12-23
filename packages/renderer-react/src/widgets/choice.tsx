// The segmented choice control (HAK-294), v2's segmented control (HAK-142): flush segments split by hairlines,
// the current one lit, each a target. A tap sends the option as the action's one text argument; with optimistic
// feedback the tapped segment lights at once and stays lit until the device reports it. The first `limit` options
// show, in list order; the rest are in the drawer.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { conditionMatches, type WidgetNode } from '@haku/contracts/widgets'
import { NamedIconSvg } from '../display/haku-icon.tsx'
import { iconData } from '../display/icons.ts'
import { choiceOptions, choiceRows, focusIndex, type ChoiceOption } from './choice-model.ts'
import { useCommand, type CommandContext } from './command.ts'
import { read, type Scope } from './model.ts'

type Node = Extract<WidgetNode, { type: 'choice' }>
type Show = 'label' | 'icon' | 'both'

/** `redacted`: in a loading skeleton the current option is sample data, so no segment is lit (doc 30). */
export function Choice({ node, scope, context, path, redacted }: { node: Node; scope: Scope; context: CommandContext; path: string; redacted?: boolean }) {
  const reported = read(node.value, scope)
  const command = useCommand(context, node.action, node.policy, reported, node.value.ref)
  const options = choiceOptions(node, scope, node.limit)
  const rows = choiceRows(options.length, node.arrangement)
  // `selected`: the reported option is lit only while its conditions hold; an option just tapped lights regardless.
  const held = command.requested !== undefined && command.shown === command.requested
  const dark = !held && !!node.selected && !conditionMatches(node.selected, scope)
  const selected = redacted || dark ? -1 : options.findIndex(option => option.value === command.shown)
  const [focused, setFocused] = useState<string>()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const resource = context.resources[node.action.input]
  // A ready device that doesn't take the action has no choice to offer. A stale or offline one reports no actions:
  // the segments stay, disabled, rather than vanishing.
  if (resource?.availability === 'ready' && !resource.actions.includes(node.action.name)) return null
  if (!options.length) return null
  const preference = node.show === undefined ? 'label' : read(node.show, scope)
  const show: Show = preference === 'icon' || preference === 'both' ? preference : 'label'
  const focusedIndex = options.findIndex(option => option.value === focused)
  const tabStop = focusedIndex >= 0 ? focusedIndex : Math.max(0, selected)
  const choose = (option: ChoiceOption) => {
    if (command.ready && option.value !== command.shown) command.send({ [node.arg]: option.value }, option.value)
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
  const segment = (option: ChoiceOption, index: number, row: number, start: number) =>
    <Segment key={option.value} option={option} show={show} lit={index === selected} ready={command.ready} tabIndex={index === tabStop ? 0 : -1}
      buttonRef={element => { buttons.current[index] = element }} onChoose={() => choose(option)}
      onKeyDown={event => keyDown(event, index, row, start)} onFocus={() => setFocused(option.value)} />
  let start = 0
  return <div className="hw-segments" role="radiogroup" aria-label={node.label} data-path={path} data-rows={rows.length}
    data-input={node.action.input} data-action={node.action.name} data-blocked={!command.ready || undefined}
    data-pending={command.pending || undefined}>
    {rows.map((count, row) => {
      const first = start
      start += count
      return <div className="hw-segments-row" key={row}>
        {options.slice(first, first + count).map((option, col) => segment(option, first + col, row, first))}
      </div>
    })}
  </div>
}



function Segment({ option, show, lit, ready, tabIndex, buttonRef, onChoose, onKeyDown, onFocus }: {
  option: ChoiceOption; show: Show; lit: boolean; ready: boolean; tabIndex: number
  buttonRef: (element: HTMLButtonElement | null) => void; onChoose: () => void; onKeyDown: (event: KeyboardEvent) => void; onFocus: () => void
}) {
  const paths = show !== 'label' && option.icon ? iconData(option.icon) : undefined
  // Icon only, but without an icon to draw: the label stands in, so no segment is blank.
  const label = show === 'both' || !paths
  return <button ref={buttonRef} type="button" role="radio" className="hw-segment" aria-checked={lit} data-lit={lit || undefined}
    data-show={paths ? show : 'label'} aria-label={label ? undefined : option.label} aria-disabled={!ready || undefined} tabIndex={tabIndex}
    onKeyDown={onKeyDown} onFocus={onFocus} onClick={() => { if (ready) onChoose() }}>
    {/* Lit, the glyph fills (ADR-034's selected state). */}
    {paths && <NamedIconSvg width={24} height={24} paths={lit ? paths.fill ?? paths.regular : paths.regular} />}
    {label && <SegmentLabel text={option.label} />}
  </button>
}

// The narrower widths, then the smaller sizes, a label steps through until every word fits its segment (HAK-366). v2's
// Geist set "Medium" whole in a fifth of a 4×1; Google Sans Flex is wider, so a long word narrows on its width axis
// before it shrinks, and breaks inside itself only when nothing else fits.
const fitSteps = [[92, 1], [84, 1], [76, 1], [76, .92], [76, .85]] as const

/** A segment's label that never breaks inside a word while a narrower or smaller setting of it fits. */
function SegmentLabel({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const label = ref.current
    const segment = label?.parentElement
    if (!label || !segment) return
    const fit = () => {
      label.style.fontStretch = ''
      label.style.fontSize = ''
      delete label.dataset.break
      const size = parseFloat(getComputedStyle(label).fontSize)
      const overflows = () => label.scrollWidth > label.clientWidth + .5
      for (const [stretch, scale] of fitSteps) {
        if (!overflows()) return
        label.style.fontStretch = `${stretch}%`
        if (scale !== 1 && size) label.style.fontSize = `${size * scale}px`
      }
      if (overflows()) label.dataset.break = ''
    }
    fit()
    // The segment's width comes from the tile, not its label, so fitting never feeds back into what it watches.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : undefined
    observer?.observe(segment)
    // A label fitted in a fallback face fits again once the web font arrives, which can be after the first layout.
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    let live = true
    void fonts?.ready.then(() => { if (live) fit() })
    fonts?.addEventListener('loadingdone', fit)
    return () => { live = false; observer?.disconnect(); fonts?.removeEventListener('loadingdone', fit) }
  }, [text])
  return <span ref={ref} className="hw-segment-label">{text}</span>
}
