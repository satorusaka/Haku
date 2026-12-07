// The More drawer (HAK-143, ADR-039): a system-drawn panel over the dimmed page, centred, for the settings that don't
// fit on the tile. The widget declares its rows as data; Base UI's Dialog supplies the modal mechanics (focus, Escape,
// outside press, scroll lock) and the look is Haku's own. Changes go out as they're made: there is no Done.
import { Dialog } from '@base-ui/react/dialog'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { feedbackFor } from '../index.tsx'
import { DrawerRows, findChoice, findToggles, MemberToggle, trackLimit, type VisibleRow, type VisibleSection } from './drawer-rows.tsx'
import { evaluate } from './expressions.ts'
import { namedIcons } from './icons.ts'
import { Icon } from './primitives.tsx'
import { clamp, useHeld } from './range-gesture.ts'
import { referenceCellPitch } from './style.ts'
import { StyledSurface } from './surface.tsx'
import { controlArgument, type Context } from './widget.tsx'

/** The drawer's width at 100% zoom; it scales with the page zoom and never comes closer than 15 px to the screen's sides. */
export const drawerWidth = 462
/** A list row's height: the touch target. */
const optionHeight = 44
/** How long the list page stays after a choice before sliding back, so the lit option is seen. */
export const returnAfterMs = 250
/** The longest a height glide between pages can take; past it the drawer lets go even if no transitionend came. */
const resizeMs = 250

type Choice = Extract<VisibleRow, { kind: 'choice' }>
const iconData = (name: string | undefined) => name === undefined ? undefined : namedIcons[name as keyof typeof namedIcons]

/** Which sides of a scroller have more to show. */
function scrollFade(element: HTMLElement | null) {
  if (!element) return { top: false, bottom: false }
  const end = element.scrollHeight - element.clientHeight
  return { top: element.scrollTop > 0, bottom: element.scrollTop < end - 1 }
}

/** No slide when the person asked for less motion, or on a low-power display. */
function useReducedMotion(lowPower: boolean) {
  const query = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [reduced, setReduced] = useState(query)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReduced(media.matches)
    media.addEventListener?.('change', change)
    return () => media.removeEventListener?.('change', change)
  }, [])
  return reduced || lowPower
}

/** The only row, when the drawer is one long choice (a Segmented Control's overflow): it opens straight on the list. */
function onlyChoice(sections: VisibleSection[]): Choice | undefined {
  const rows = sections.flatMap(section => section.rows)
  const [only] = rows
  return rows.length === 1 && only?.kind === 'choice' && only.options.length > trackLimit ? only : undefined
}

export function MoreDrawer({ title, kind, sections, context, open, onOpenChange, dismissible = true }: {
  title: string; sections: VisibleSection[]; context: Context; open: boolean; onOpenChange: (open: boolean) => void
  /** What the widget is (its package title, "Climate"), shown under the title on the root page. */
  kind?: string
  /** False while the long-press that opened it is still down, so its release on the dim doesn't close it. */
  dismissible?: boolean
}) {
  const zoom = context.style.cellPitch / referenceCellPitch
  const size = { '--hd2-drawer-width': `min(${drawerWidth * zoom}px, 100vw - 30px)` } as CSSProperties
  const reduced = useReducedMotion(context.style.lowPower)
  const [page, setPage] = useState<string | null>(null)
  // Which way the last page move went. Opening sets none, so the drawer's own entrance is the only motion on open.
  const [enter, setEnter] = useState<'forward' | 'back' | undefined>(undefined)
  const popup = useRef<HTMLDivElement>(null)
  // The drawer's height as the person last saw it, taken just before a page move, so the new page can grow from it.
  const from = useRef<number | undefined>(undefined)
  const go = (next: string | null) => {
    from.current = popup.current?.offsetHeight
    setEnter(next === null ? 'back' : 'forward'); setPage(next)
  }
  // The drawer stays mounted while it closes, so it opens again on its root, with no page motion.
  useLayoutEffect(() => { if (open) { setPage(null); setEnter(undefined) } }, [open])
  const single = onlyChoice(sections)
  const listed = page === null ? undefined : findChoice(sections, page) ?? findToggles(sections, page)
  // A list page whose row went away (the device stopped offering it) goes back to the root.
  useEffect(() => { if (page !== null && !listed) go(null) }, [page, listed])
  const back = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(back.current), [])
  // Between pages the drawer glides from the old page's height to the new one (CSS transitions the pinned height),
  // then lets go so it follows its content again. Its centre stays put, so it grows and shrinks evenly about it.
  useLayoutEffect(() => {
    const element = popup.current
    const start = from.current
    from.current = undefined
    if (!element || start === undefined) return
    element.style.height = ''
    const end = element.offsetHeight
    if (reduced || !start || Math.abs(end - start) < 1) { delete element.dataset.resizing; return }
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
  // The page mounts with the portal, after open changes, so it is measured as it mounts and whenever its size changes.
  const body = useRef<HTMLDivElement | null>(null)
  const [fade, setFade] = useState({ top: false, bottom: false })
  const measure = () => setFade(scrollFade(body.current))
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

  return <Dialog.Root open={open} onOpenChange={next => onOpenChange(next)} disablePointerDismissal={!dismissible}>
    <Dialog.Portal>
      {/* The portal leaves the page's surface, so the drawer carries the display's style with it. */}
      <StyledSurface style={context.style} className="hd2-drawer-layer">
        <Dialog.Backdrop className="hd2-drawer-dim" data-motion={reduced ? 'none' : undefined} />
        <Dialog.Popup ref={popup} className="hd2-drawer" style={size} data-motion={reduced ? 'none' : undefined}>
          <header className="hd2-drawer-header">
            {listed ? <>
              <button type="button" className="hd2-drawer-key" data-plain data-back aria-label="Back" onClick={() => go(null)}><Icon data={namedIcons['chevron-left']} /></button>
              <span className="hd2-drawer-heading">
                {/* The dialog keeps its name (the drawer title) while the heading says where you are. */}
                <span className="hd2-drawer-eyebrow"><Dialog.Title render={<span />}>{title}</Dialog.Title>{listed.section ? ` · ${listed.section}` : ''}</span>
                <span className="hd2-drawer-title" aria-hidden>{listed.row.label}</span>
              </span>
            </> : <span className="hd2-drawer-heading">
              <Dialog.Title className="hd2-drawer-title">{title}</Dialog.Title>
              {kind && kind !== title && <span className="hd2-drawer-subtitle">{kind}</span>}
            </span>}
            <Dialog.Close className="hd2-drawer-key" data-plain aria-label="Close"><Icon data={namedIcons.close} /></Dialog.Close>
          </header>
          <div ref={bodyRef} className="hd2-drawer-body" key={listed ? listed.path : 'root'} data-page={listed ? 'list' : 'root'} data-enter={enter}
            data-scroll={((!listed || listed.kind === 'toggles') && !single) || undefined} onScroll={measure} data-fade-top={(!listed && !single && fade.top) || undefined} data-fade-bottom={(!listed && !single && fade.bottom) || undefined}>
            {single ? <section className="hd2-drawer-section" aria-label={single.section}>
              {single.section && <h3 className="hd2-drawer-section-label">{single.section}</h3>}
              <OptionList choice={single} context={context} onChosen={() => {}} />
            </section>
              : listed?.kind === 'toggles' ? <div className="hd2-drawer-toggles" role="group" aria-label={listed.row.label}>
                {listed.items.map(item => <MemberToggle key={item.id} toggles={listed} item={item} context={context} />)}
              </div>
              : listed ? <OptionList choice={listed} context={context} onChosen={chosen} />
                : <DrawerRows sections={sections} context={context} onOpen={go} />}
          </div>
        </Dialog.Popup>
      </StyledSurface>
    </Dialog.Portal>
  </Dialog.Root>
}

/**
 * A choice's options as a list: 44 px rows in a recessed well, each led by its icon, the current one a raised thumb. It opens
 * scrolled so the current option is in view, with a fade on any side that has more.
 */
function OptionList({ choice, context, onChosen }: { choice: Choice; context: Context; onChosen: () => void }) {
  const { row, options } = choice
  const reported = evaluate(row.value, context.scope)
  const held = useHeld<string>(reported, feedbackFor(context.feedback, row.input, row.action))
  const current = held.value ?? reported
  const arg = controlArgument(context, row.input, row.action)
  const ready = !!context.onIntent && !!arg && context.scope.inputs[row.input]?.availability === 'ready'
  const well = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ top: false, bottom: false })
  const measure = () => { if (well.current) setFade(scrollFade(well.current)) }
  useLayoutEffect(() => {
    const element = well.current
    if (!element) return
    const index = options.findIndex(option => option.value === reported)
    const end = Math.max(0, element.scrollHeight - element.clientHeight)
    element.scrollTop = index < 0 ? 0 : clamp(index * optionHeight - (element.clientHeight - optionHeight) / 2, 0, end)
    measure()
    // Opens once per page: later reports light another option but never move the list under a finger.
  }, [])
  const choose = (value: string) => {
    if (!ready) return
    if (value !== current) {
      held.hold(value)
      held.sent(value)
      context.onIntent?.({ instanceId: context.widget.id, inputKey: row.input, action: row.action, args: { [arg!]: value } })
    }
    onChosen()
  }
  // Icons lead the rows when any option has one; then an option without one keeps an empty slot, so labels line up.
  const iconed = options.some(option => iconData(option.icon))
  // The well is the solid recess; the scroller inside it carries the fade, so options fade into the well, not the drawer.
  return <div className="hd2-drawer-well"><div ref={well} className="hd2-drawer-scroll" onScroll={measure} data-fade-top={fade.top || undefined} data-fade-bottom={fade.bottom || undefined}>
    <div role="radiogroup" aria-label={row.label} className="hd2-drawer-options">
      {options.map(option => {
        const lit = option.value === current
        return <button key={option.value} type="button" role="radio" className="hd2-drawer-option" aria-checked={lit} data-lit={lit || undefined}
          aria-disabled={!ready || undefined} onClick={() => choose(option.value)}>
          {iconed && <span className="hd2-drawer-option-icon" aria-hidden><Icon data={iconData(option.icon)} weight={lit ? 'fill' : 'regular'} /></span>}
          <span>{option.label}</span>
        </button>
      })}
    </div>
  </div></div>
}
