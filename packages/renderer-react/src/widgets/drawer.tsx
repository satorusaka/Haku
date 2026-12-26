// The More drawer (ADR-039), ported from v2 to v3: a host-drawn panel over the dimmed page, centred, for the settings
// that don't fit on the tile. The widget declares its rows as data; Base UI's Dialog supplies the modal mechanics (focus,
// Escape, outside press, scroll lock) and the look is Haku's own. Changes go out as they're made: there is no Done.
// Rows that are tile controls (toggle, stepper, level) run through the same trusted Control as the tile, so grants,
// policies, pending and rejection behave alike in both places.
import { Dialog } from '@base-ui/react/dialog'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { drawerRowControl, drawerTogglesShown, drawerTrackLimit } from '@haku/contracts/widgets'
import { NamedIconSvg } from '../display/haku-icon.tsx'
import { namedIcons } from '../display/icons.ts'
import { Control } from './control.tsx'
import { findPage, onlyChoice, rowNumberText, type DrawerOption, type ToggleItem, type VisibleChoice, type VisibleRow, type VisibleSection, type VisibleToggles } from './drawer-model.ts'
import { motionLevel, read, type Scope, type WidgetEnvironment, type WidgetIntent, type WidgetResource } from './model.ts'
import { useCommand } from './command.ts'
import { FrameClock, MotionProvider, RollingText, type MotionHost } from './motion.tsx'
import { useThumbDrag } from './thumb-drag.ts'
import { warmthGradient } from './warmth.ts'

/** The drawer's width at 100% zoom; the whole drawer scales with the zoom and never comes closer than 15 px to the screen's sides. */
export const drawerWidth = 462
/** A list row's height: the touch target. */
const optionHeight = 44
/** How long a list page stays after a choice before sliding back, so the lit option is seen. */
const returnAfterMs = 250
/** The longest a height glide between pages can take. */
const resizeMs = 250

export type DrawerContext = {
  scope: Scope
  resources: Record<string, WidgetResource>
  env: WidgetEnvironment
  onIntent?: (intent: WidgetIntent) => Promise<void>
}

type IconName = keyof typeof namedIcons
function Glyph({ name, fill = false, size = 20 }: { name: string | undefined; fill?: boolean; size?: number }) {
  const paths = name !== undefined && Object.hasOwn(namedIcons, name) ? namedIcons[name as IconName] : undefined
  if (!paths) return null
  return <NamedIconSvg width={size} height={size} paths={fill ? paths.fill ?? paths.regular : paths.regular} />
}

/** Which sides of a scroller have more to show. */
function scrollFade(element: HTMLElement | null) {
  if (!element) return { top: false, bottom: false }
  const end = element.scrollHeight - element.clientHeight
  return { top: element.scrollTop > 0, bottom: element.scrollTop < end - 1 }
}


const Rejected = ({ shown }: { shown: boolean }) => shown ? <span className="hw-drawer-status" role="status">Rejected</span> : null

/** A short choice: a recessed track whose raised thumb slides to the chosen option, each option its icon over its label. */
function ChoiceTrack({ choice, context }: { choice: VisibleChoice; context: DrawerContext }) {
  const { row, options } = choice
  const command = useCommand(context, row.action, row.policy, read(row.value, context.scope), row.value.ref)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const selected = options.findIndex(option => option.value === command.shown)
  // The thumb rests on the option asked for until the device reports it, so a dropped thumb never slides back first.
  const resting = command.requested === undefined ? selected : options.findIndex(option => option.value === command.requested)
  const choose = (option: DrawerOption | undefined) => {
    const current = command.requested ?? command.shown
    if (option && option.value !== current) command.send({ [row.arg]: option.value }, option.value)
  }
  // The thumb can be dragged along the track, as in v2: while dragged, the option under it is the one lit.
  const drag = useThumbDrag(options.length, index => choose(options[index]))
  const lit = drag.index ?? resting
  return <div className="hw-drawer-row" data-row="choice">
    {row.label !== choice.section && <span className="hw-drawer-caption" aria-hidden>{row.label}</span>}
    <div className="hw-drawer-track" role="radiogroup" aria-label={row.label} data-pending={command.pending || undefined}
      {...(command.ready ? drag.handlers : {})}
      style={{ '--hw-thumb-count': options.length, '--hw-thumb-index': Math.max(0, resting),
        ...(drag.x === undefined ? {} : { '--hw-thumb-x': `${drag.x}px` }) } as CSSProperties}>
      <span className="hw-drawer-thumb" data-thumb aria-hidden data-empty={lit < 0 || undefined} data-dragging={drag.x !== undefined || undefined} />
      {options.map((option, index) => {
        const on = index === lit
        return <button key={option.value} ref={element => { buttons.current[index] = element }} type="button" role="radio"
          className="hw-drawer-segment" aria-checked={index === selected} data-lit={on || undefined} aria-disabled={!command.ready || undefined}
          tabIndex={index === Math.max(0, selected) ? 0 : -1}
          onKeyDown={event => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
              : step === undefined ? undefined : (index + step + options.length) % options.length
            if (next === undefined) return
            event.preventDefault()
            buttons.current[next]?.focus()
          }}
          onClick={() => { if (command.ready) choose(option) }}>
          {option.icon && <Glyph name={option.icon} fill={on} size={18} />}
          <span className="hw-drawer-segment-label">{option.label}</span>
        </button>
      })}
    </div>
    <Rejected shown={command.error} />
  </div>
}

/** A long choice, or half of a pair: a raised select row with its current value, opening the list page. */
function SelectRow({ choice, context, onOpen, half }: { choice: VisibleChoice; context: DrawerContext; onOpen: (path: string) => void; half?: boolean }) {
  const { row } = choice
  const reported = read(row.value, context.scope)
  const value = choice.options.find(option => option.value === reported)?.label ?? (typeof reported === 'string' ? reported : '—')
  const resource = context.resources[row.action.input]
  return <div className="hw-drawer-row" data-row={half ? 'half' : 'choice'}>
    <button type="button" className="hw-drawer-select" aria-label={`${row.label}: ${value}`}
      disabled={resource?.availability !== 'ready' || !context.onIntent} onClick={() => onOpen(choice.path)}>
      <span className="hw-drawer-select-text">
        {(half || row.label !== choice.section) && <span className="hw-drawer-caption">{row.label}</span>}
        <span className="hw-drawer-select-value">{value}</span>
      </span>
      <span className="hw-drawer-chevron" aria-hidden><Glyph name="chevron_right" /></span>
    </button>
  </div>
}

/** A choice's options as a list page: 44 px rows in a recessed well, the current one raised, opened on the current one. */
function OptionList({ choice, context, onChosen }: { choice: VisibleChoice; context: DrawerContext; onChosen: () => void }) {
  const { row, options } = choice
  const reported = read(row.value, context.scope)
  const command = useCommand(context, row.action, row.policy, reported, row.value.ref)
  const well = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ top: false, bottom: false })
  const measure = () => setFade(scrollFade(well.current))
  useLayoutEffect(() => {
    const element = well.current
    if (!element) return
    const index = options.findIndex(option => option.value === reported)
    const end = Math.max(0, element.scrollHeight - element.clientHeight)
    element.scrollTop = index < 0 ? 0 : Math.min(end, Math.max(0, index * optionHeight - (element.clientHeight - optionHeight) / 2))
    measure()
    // Once per page: later reports light another option but never move the list under a finger.
  }, [])
  const iconed = options.some(option => option.icon)
  return <div className="hw-drawer-well"><div ref={well} className="hw-drawer-scroll" onScroll={measure}
    data-fade-top={fade.top || undefined} data-fade-bottom={fade.bottom || undefined}>
    <div role="radiogroup" aria-label={row.label} className="hw-drawer-options">
      {options.map(option => {
        const lit = option.value === command.shown
        return <button key={option.value} type="button" role="radio" className="hw-drawer-option" aria-checked={lit} data-lit={lit || undefined}
          aria-disabled={!command.ready || undefined} onClick={() => {
            if (!command.ready) return
            if (option.value !== command.shown) command.send({ [row.arg]: option.value }, option.value)
            onChosen()
          }}>
          {iconed && <span className="hw-drawer-option-icon" aria-hidden><Glyph name={option.icon} fill={lit} /></span>}
          <span>{option.label}</span>
        </button>
      })}
    </div>
    <Rejected shown={command.error} />
  </div></div>
}

/** A control row the shared Control draws: its label beside (or over) the host's own visuals. */
function ControlRow({ item, context }: { item: Extract<VisibleRow, { kind: 'stepper' | 'toggle' | 'level' }>; context: DrawerContext }) {
  const { row } = item
  const node = drawerRowControl(row) as Parameters<typeof Control>[0]['node']
  const resource = context.resources[row.action.input]
  const gradient = row.kind === 'level' && row.gradient === 'warmth' ? warmthGradient(row.min, row.max) : undefined
  // The row marks its own rejection, as the drawer's other rows do; the tile shows the host's words.
  const [failed, setFailed] = useState(false)
  const level = motionLevel(context.env)
  const motion = useMemo((): MotionHost => ({ level, active: { count: 0 }, clock: new FrameClock() }), [level])
  const sink = context.onIntent
  const onIntent = useMemo(() => sink && (async (intent: WidgetIntent) => {
    setFailed(false)
    try { await sink(intent) } catch (error) { setFailed(true); throw error }
  }), [sink])
  return <div className="hw-drawer-row" data-row={row.kind} style={gradient ? { '--hw-drawer-gradient': gradient } as CSSProperties : undefined}
    data-gradient={gradient ? 'warmth' : undefined}>
    <span className="hw-drawer-label">{row.label}</span>
    <Control node={node} scope={context.scope} resource={resource} onIntent={onIntent} thumb={row.kind === 'toggle'}>
      {(state, part) => {
        if (part) return <Glyph name={part === 'increment' ? 'add' : 'remove'} />
        if (row.kind === 'toggle') return <span className="hw-drawer-switch-thumb" data-thumb aria-hidden>
          <Glyph name={row.icon ?? 'power_settings_new'} fill={state.value === true} size={22} />
        </span>
        const text = rowNumberText(row, state.value, context.scope, context.env.locale)
        return row.kind === 'level'
          ? <span className="hw-drawer-level-value" aria-hidden>{text}</span>
          : <span className="hw-drawer-stepper-value"><MotionProvider value={motion}>
            {typeof state.value === 'number' ? <RollingText text={text} numeric={state.value} /> : text}
          </MotionProvider></span>
      }}
    </Control>
    <Rejected shown={failed} />
  </div>
}

/**
 * One switch of a toggles row (a group's member): its own name and a switch. Each member is its own stream, so several
 * can be switched at once, and shows its asked-for state while optimistic.
 */
function MemberToggle({ toggles, item, context }: { toggles: VisibleToggles; item: ToggleItem; context: DrawerContext }) {
  const { row } = toggles
  const command = useCommand(context, row.action, row.policy, item.isOn)
  const isOn = command.shown === true
  const set = (on: boolean) => { if (on !== (command.requested ?? command.shown === true)) command.send({ ...item.args, [row.arg]: on }, on) }
  // The thumb can be dragged across: let go past the middle and it switches, short of it and it springs back.
  const drag = useThumbDrag(2, index => set(index === 1))
  const resting = typeof command.requested === 'boolean' ? command.requested : isOn
  return <div className="hw-drawer-row" data-row="toggle">
    <span className="hw-drawer-label">{item.label}</span>
    <button type="button" role="switch" className="hw-drawer-switch" aria-label={item.label} aria-checked={isOn}
      disabled={!command.ready} data-pending={command.pending || undefined} {...(command.ready ? drag.handlers : {})}
      style={switchThumb(resting, drag.x)} data-dragging={drag.x !== undefined || undefined} data-on={resting || undefined} onClick={() => set(!resting)}>
      <span className="hw-drawer-switch-thumb" data-thumb aria-hidden>
        <Glyph name="power_settings_new" fill={resting} size={22} />
      </span>
    </button>
    <Rejected shown={command.error} />
  </div>
}

/** Where a drawer switch's thumb sits: at the end when on, or wherever a finger has dragged it. */
export function switchThumb(on: boolean, x: number | undefined) {
  return { '--hw-thumb-index': on ? 1 : 0, ...(x === undefined ? {} : { '--hw-thumb-x': `${x}px` }) } as CSSProperties
}

/** A switch for each item, the first eight in place and the rest behind Show all. */
function TogglesRow({ toggles, context, onOpen }: { toggles: VisibleToggles; context: DrawerContext; onOpen: (path: string) => void }) {
  const { row, items } = toggles
  const more = items.length > drawerTogglesShown
  return <div className="hw-drawer-toggles" role="group" aria-label={row.label}>
    {row.label !== toggles.section && <span className="hw-drawer-caption" aria-hidden>{row.label}</span>}
    {items.slice(0, more ? drawerTogglesShown - 1 : drawerTogglesShown).map(item => <MemberToggle key={item.id} toggles={toggles} item={item} context={context} />)}
    {more && <button type="button" className="hw-drawer-select" data-show-all onClick={() => onOpen(toggles.path)}>
      <span className="hw-drawer-select-text"><span className="hw-drawer-select-value">Show all {items.length}</span></span>
      <span className="hw-drawer-chevron" aria-hidden><Glyph name="chevron_right" /></span>
    </button>}
  </div>
}

function DrawerRows({ sections, context, onOpen }: { sections: VisibleSection[]; context: DrawerContext; onOpen: (path: string) => void }): ReactNode {
  return sections.map((section, s) => <section key={s} className="hw-drawer-section" aria-label={section.label}>
    {section.label && <h3 className="hw-drawer-section-label">{section.label}</h3>}
    {section.rows.map(item => {
      switch (item.kind) {
        case 'choice':
          return item.options.length <= drawerTrackLimit
            ? <ChoiceTrack key={item.path} choice={item} context={context} />
            : <SelectRow key={item.path} choice={item} context={context} onOpen={onOpen} />
        case 'pair':
          return <div key={item.path} className="hw-drawer-pair">
            {item.halves.map(half => <SelectRow key={half.path} choice={half} context={context} onOpen={onOpen} half />)}
          </div>
        case 'toggles': return <TogglesRow key={item.path} toggles={item} context={context} onOpen={onOpen} />
        default: return <ControlRow key={item.path} item={item} context={context} />
      }
    })}
  </section>)
}

export function MoreDrawer({ title, subtitle, sections, context, open, onOpenChange, dismissible = true }: {
  title: string; subtitle?: string; sections: VisibleSection[]; context: DrawerContext
  open: boolean; onOpenChange: (open: boolean) => void
  /** False while the long-press that opened it is still down, so its release on the dim doesn't close it. */
  dismissible?: boolean
}) {
  const { env } = context
  const reduced = env.lowPower || env.reducedMotion
  const [page, setPage] = useState<string | null>(null)
  // Which way the last page move went. Opening sets none, so the drawer's own entrance is the only motion on open.
  const [enter, setEnter] = useState<'forward' | 'back' | undefined>(undefined)
  const popup = useRef<HTMLDivElement>(null)
  // The drawer's height just before a page move, so the new page can grow from it.
  const from = useRef<number | undefined>(undefined)
  const go = (next: string | null) => {
    from.current = popup.current?.offsetHeight
    setEnter(next === null ? 'back' : 'forward'); setPage(next)
  }
  useLayoutEffect(() => { if (open) { setPage(null); setEnter(undefined) } }, [open])
  const single = onlyChoice(sections)
  const listed = page === null ? undefined : findPage(sections, page)
  // A list page whose row went away (the device stopped offering it) goes back to the root.
  useEffect(() => { if (page !== null && !listed) go(null) }, [page, listed])
  const back = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(back.current), [])
  // Between pages the drawer glides from the old page's height to the new one, then follows its content again.
  useLayoutEffect(() => {
    const element = popup.current
    const start = from.current
    from.current = undefined
    if (!element || start === undefined) return
    element.style.height = ''
    const end = element.offsetHeight
    if (reduced || !start || Math.abs(end - start) < 1) return
    const release = () => { clearTimeout(timer); element.removeEventListener('transitionend', ended); element.style.height = ''; delete element.dataset.resizing }
    const ended = (event: TransitionEvent) => { if (event.target === element && event.propertyName === 'height') release() }
    element.style.height = `${start}px`
    element.dataset.resizing = ''
    void element.offsetHeight
    element.style.height = `${end}px`
    element.addEventListener('transitionend', ended)
    const timer = setTimeout(release, resizeMs + 100)
    return () => { clearTimeout(timer); element.removeEventListener('transitionend', ended) }
  }, [listed?.path])
  // The root page scrolls when it outgrows the screen; a fade marks each side with more.
  const body = useRef<HTMLDivElement | null>(null)
  const [fade, setFade] = useState({ top: false, bottom: false })
  const resized = useRef<ResizeObserver | undefined>(undefined)
  const bodyRef = useCallback((element: HTMLDivElement | null) => {
    resized.current?.disconnect()
    body.current = element
    if (!element) return
    setFade(scrollFade(element))
    if (typeof ResizeObserver === 'undefined') return
    resized.current = new ResizeObserver(() => setFade(scrollFade(element)))
    resized.current.observe(element)
    for (const child of Array.from(element.children)) resized.current.observe(child)
  }, [])
  const chosen = () => {
    clearTimeout(back.current)
    back.current = setTimeout(() => go(null), returnAfterMs)
  }
  // The whole drawer follows the zoom (HAK-433): it is drawn at its 100% size and scaled with CSS zoom, never coming
  // closer than 15 px to the screen's sides.
  const scale = env.zoom / 100
  const layer = {
    '--hw-drawer-zoom': scale,
    '--hw-drawer-width': `min(${drawerWidth}px, (100vw - 30px) / ${scale})`,
    '--hw-color': env.keyColor,
  } as CSSProperties
  const root = !listed && !single
  return <Dialog.Root open={open} onOpenChange={next => onOpenChange(next)} disablePointerDismissal={!dismissible}>
    <Dialog.Portal>
      <div className="hw-drawer-layer" data-theme={env.theme} data-surface={env.surface ?? 'solid'} data-motion={reduced ? 'none' : undefined}
        data-low-power={env.lowPower || undefined} dir={env.direction} lang={env.locale} style={layer}>
        <Dialog.Backdrop className="hw-drawer-dim" />
        <Dialog.Popup ref={popup} className="hw-drawer">
          <header className="hw-drawer-header">
            {listed ? <>
              <button type="button" className="hw-drawer-key" data-back aria-label="Back" onClick={() => go(null)}><Glyph name="chevron_left" size={32} /></button>
              <span className="hw-drawer-heading">
                <span className="hw-drawer-eyebrow"><Dialog.Title render={<span />}>{title}</Dialog.Title>{listed.section ? ` · ${listed.section}` : ''}</span>
                <span className="hw-drawer-title" aria-hidden>{listed.row.label}</span>
              </span>
            </> : <span className="hw-drawer-heading">
              <Dialog.Title className="hw-drawer-title">{title}</Dialog.Title>
              {subtitle && <span className="hw-drawer-subtitle">{subtitle}</span>}
            </span>}
            <Dialog.Close className="hw-drawer-key" aria-label="Close"><Glyph name="close" /></Dialog.Close>
          </header>
          <div ref={bodyRef} className="hw-drawer-body" key={listed ? listed.path : 'root'} data-page={listed ? 'list' : 'root'} data-enter={enter}
            data-scroll={(root || listed?.kind === 'toggles') || undefined} onScroll={() => setFade(scrollFade(body.current))}
            data-fade-top={(root && fade.top) || undefined} data-fade-bottom={(root && fade.bottom) || undefined}>
            {single ? <section className="hw-drawer-section" aria-label={single.section}>
              {single.section && <h3 className="hw-drawer-section-label">{single.section}</h3>}
              <OptionList choice={single} context={context} onChosen={() => {}} />
            </section>
              : listed?.kind === 'toggles' ? <div className="hw-drawer-toggles" role="group" aria-label={listed.row.label}>
                {listed.items.map(item => <MemberToggle key={item.id} toggles={listed} item={item} context={context} />)}
              </div>
              : listed ? <OptionList choice={listed} context={context} onChosen={chosen} />
                : <DrawerRows sections={sections} context={context} onOpen={go} />}
          </div>
        </Dialog.Popup>
      </div>
    </Dialog.Portal>
  </Dialog.Root>
}

/** The More button: the host's glyph, named for the drawer it opens. */
export function MoreButton({ title, disabled, onOpen, outset }: { title: string; disabled: boolean; onOpen: () => void; outset?: boolean }) {
  return <button type="button" className="hw-control hw-more" data-plain="true" data-outset={outset || undefined} aria-label={`More settings for ${title}`}
    aria-haspopup="dialog" disabled={disabled} onClick={onOpen}>
    <NamedIconSvg width="calc(24 * var(--u))" height="calc(24 * var(--u))" paths={namedIcons.more_horiz.regular} />
  </button>
}

/** Holding still this long anywhere on a tile with a drawer opens it (ADR-039). */
export const longPressMs = 500
/** Moving this far first starts a drag instead. */
const longPressSlop = 8

/**
 * Long-press on the tile: a hold of 500 ms with less than 8 px of movement opens the drawer and cancels the gesture of the
 * control under the finger, so a held button or slider sends nothing. Parts marked `data-long-press="off"` (a stepper's
 * − and +, which repeat while held) never open it.
 */
export function useLongPress(enabled: () => boolean, open: () => void, held: (down: boolean) => void) {
  const press = useRef<{ id: number; x: number; y: number; target: EventTarget | null; timer: ReturnType<typeof setTimeout> } | undefined>(undefined)
  const swallow = useRef(false)
  const stop = () => { if (press.current) clearTimeout(press.current.timer); press.current = undefined }
  useEffect(() => stop, [])
  return {
    onPointerDownCapture(event: ReactPointerEvent<HTMLElement>) {
      stop()
      swallow.current = false
      if (!enabled() || !event.isPrimary || event.button !== 0) return
      if (!event.currentTarget.contains(event.target as Node) || (event.target as Element).closest?.('[data-long-press="off"]')) return
      const { pointerId: id, clientX: x, clientY: y, target } = event
      press.current = { id, x, y, target, timer: setTimeout(() => {
        press.current = undefined
        swallow.current = true
        // The control under the finger gives up its gesture: a drag is cancelled, a tap swallowed below.
        target?.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, isPrimary: true }))
        held(true)
        const release = () => { held(false); window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release) }
        window.addEventListener('pointerup', release)
        window.addEventListener('pointercancel', release)
        open()
      }, longPressMs) }
    },
    onPointerMoveCapture(event: ReactPointerEvent<HTMLElement>) {
      const current = press.current
      if (current && current.id === event.pointerId && Math.hypot(event.clientX - current.x, event.clientY - current.y) > longPressSlop) stop()
    },
    onPointerUpCapture: stop,
    onPointerCancelCapture(event: ReactPointerEvent<HTMLElement>) { if (event.isTrusted) stop() },
    onClickCapture(event: ReactMouseEvent<HTMLElement>) {
      if (!swallow.current) return
      swallow.current = false
      event.preventDefault()
      event.stopPropagation()
    },
    onContextMenu(event: ReactMouseEvent<HTMLElement>) { if (enabled()) event.preventDefault() },
  }
}
