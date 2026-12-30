import type { WidgetTrack } from '@haku/contracts/widgets'
import { layoutRect, screenScale } from './measure.ts'

type Need = { start:number; span:number; minimum:number; preferred:number }

/** One axis. Place shorter spans first, preserving source order at equal lengths. */
export function allocateTracks(tracks:WidgetTrack[], needs:Need[], available:number, gap:number) {
  const sizes = tracks.map(track => track.kind === 'fixed' ? track.size : 0)
  const free = () => available - gap*(tracks.length-1) - sizes.reduce((a,b) => a+b,0)
  let feasible = true
  const sorted = [...needs].sort((a,b) => a.span-b.span)
  const isFlex = (i:number) => tracks[i]!.kind === 'flex'
  // Content sizes intrinsic tracks: first to its minimum, then towards its preferred size while room is left.
  for (const intrinsic of [false,true]) {
    for (const need of sorted) {
      const indices = Array.from({length:need.span},(_,i)=>need.start+i)
      if (indices.some(isFlex)) continue
      const used = indices.reduce((sum,i)=>sum+sizes[i]!,gap*(need.span-1))
      const deficit = Math.max(0,(intrinsic ? need.preferred : need.minimum)-used)
      const eligible = indices.filter(i => tracks[i]!.kind === 'intrinsic')
      // As below, a shortfall under one pixel is rounding: a 1 px hairline in a fixed 1.34 track is 0.99 px at 74%.
      if (!eligible.length) { if (deficit >= 1 && !intrinsic) feasible = false; continue }
      const growth = intrinsic ? Math.min(deficit,Math.max(0,free())) : deficit
      for (const i of eligible) sizes[i] = sizes[i]! + growth/eligible.length
    }
  }
  // Flex tracks share what is left by weight, like CSS 1fr (HAK-455): each takes its share, unless content in it can't
  // get that small, when it keeps its content's minimum and the others share the rest. So weights hold whenever the
  // content fits its share; lists that fit their room don't push.
  const floors = tracks.map(() => 0)
  for (const need of sorted) {
    const indices = Array.from({length:need.span},(_,i)=>need.start+i)
    if (!indices.every(isFlex)) continue
    // A cell across several flex tracks spreads its minimum over them by weight.
    const weight = indices.reduce((sum,i) => sum + (tracks[i] as {weight:number}).weight, 0)
    const content = need.minimum - gap*(need.span-1)
    for (const i of indices) floors[i] = Math.max(floors[i]!, content*(tracks[i] as {weight:number}).weight/weight)
  }
  const flexible = tracks.flatMap((t,i) => t.kind === 'flex' ? [i] : [])
  const frozen = new Set<number>()
  let room = Math.max(0, free())
  for (;;) {
    const open = flexible.filter(i => !frozen.has(i))
    const weight = open.reduce((sum,i) => sum + (tracks[i] as {weight:number}).weight, 0)
    const share = weight ? room/weight : 0
    const pinned = open.filter(i => floors[i]! > (tracks[i] as {weight:number}).weight*share)
    if (!pinned.length) { for (const i of open) sizes[i] = (tracks[i] as {weight:number}).weight*share; break }
    for (const i of pinned) { frozen.add(i); sizes[i] = floors[i]!; room -= floors[i]! }
    if (room < 0) { for (const i of flexible.filter(i => !frozen.has(i))) sizes[i] = 0; break }
  }
  const remaining = free()
  // Hosts measure the box in whole CSS px (clientWidth), while fixed tracks scale by a fractional zoom: a shortfall
  // under one pixel is rounding, not overflow (a 120 px row at 87.8% is 105.36 px in a 105 px box).
  return { sizes, feasible: feasible && remaining > -1 }
}

/** Round edges once, so neighbouring cells share the same physical pixel boundary. */
export function snapEdges(sizes:number[],gap:number,dpr:number) {
  let edge = 0
  const snap = (x:number) => Math.round(x*dpr)/dpr
  return sizes.map(size => {
    const start = edge
    edge += size + gap
    return snap(edge-gap)-snap(start)
  })
}

const visible = (el:HTMLElement) => el.getClientRects().length > 0
/** A tile's elements. A slider draws its words a second time over its level (level.tsx): that copy is never measured. */
const tileElements = (root:Element, selector:string) =>
  Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(el => !el.closest('.hw-level-copy'))

/** The words over a slider's level drop what the words under it dropped, so the two always line up. */
function matchCopies(root:HTMLElement) {
  for (const copy of Array.from(root.querySelectorAll('.hw-level-copy'))) {
    const fitted = '[data-choice],[data-priority]'
    const originals = tileElements(copy.closest('.hw-control')!,fitted)
    copy.querySelectorAll<HTMLElement>(fitted).forEach((el,i) => {
      const original = originals[i]
      if (!original) return
      el.hidden = original.hidden
      if (original.dataset.fitRemoved) el.dataset.fitRemoved = 'true'
      else delete el.dataset.fitRemoved
    })
  }
}

/** A control is checked by the box it draws, as any node: its 44 px tap area is drawn over its neighbours and takes no
 * room, so tap areas that overlap or reach past the tile are not overflow. A control is unreachable only when something
 * else in its tile covers its centre. */
function unreachable(el:HTMLElement, scale:number) {
  const r = layoutRect(el,scale)
  // The hit test runs on screen, so it asks for the control's centre in screen px.
  const hit = el.ownerDocument.elementFromPoint?.(r.x*scale + r.width*scale/2, r.y*scale + r.height*scale/2)
  return !!hit && hit.closest('.hw') === el.closest('.hw') && !el.contains(hit)
}

/** Trimmed text pads its box so ink past the cap height is not clipped; the padding hangs into its neighbours by a
 * matching negative margin, so the cap box without the padding is what takes space. */
function trimmedBox(el:HTMLElement, scale:number) {
  const r = layoutRect(el,scale)
  const style = el.ownerDocument.defaultView?.getComputedStyle(el)
  const top = parseFloat(style?.paddingTop ?? '0') || 0, bottom = parseFloat(style?.paddingBottom ?? '0') || 0
  return new DOMRect(r.x,r.y+top,r.width,Math.max(0,r.height-top-bottom))
}

/** Browser text metrics and placement are read together, after fonts and layout settle. */
export function inspectLayout(root:HTMLElement) {
  // Tight text keeps room for its ink past its line box without taking space (composition.css). Scroll extents would
  // count it, so it is taken away while the tile is read: overflow is judged on the line boxes, as the layout is.
  const inspecting = root.hasAttribute('data-inspecting')
  root.setAttribute('data-inspecting','')
  try { return inspect(root) } finally { if (!inspecting) root.removeAttribute('data-inspecting') }
}

const tightText = ':is(.hw-text,.hw-value)[data-sized][data-leading="tight"]:not([data-trim])'
const oneLineText = ':is(.hw-text,.hw-value):not([data-lines],[data-trim])'

function inspect(root:HTMLElement) {
  // Boxes are read in the tile's own px, so a tile scaled on screen (Studio's canvas zoom) fits as it does on a display.
  const scale = screenScale(root)
  const box = layoutRect(root,scale)
  const available = {width:box.width,height:box.height}
  const required = {...available}
  let path = root.dataset.path ?? ''
  let status:'ok'|'REQUIRED_OVERFLOW'|'FIT_BUDGET'|'RENDER_FAILED' = tileElements(root,'[data-render-failed]').length ? 'RENDER_FAILED' : root.dataset.fitBudget === 'true' ? 'FIT_BUDGET' : 'ok'
  const removed = tileElements(root,'[data-fit-removed]').map(el=>el.dataset.path ?? '')
  const selected = tileElements(root,'[data-choice]').find(visible)
  // What is set to its container's end hangs out over its start, which no scroll extent counts. An alternative that does
  // doesn't fit, whether it hangs out of its own box or its box hangs out of the column it stands in.
  const start = selected && Math.max(layoutRect(selected,scale).left, selected.parentElement!.matches('.hw-row,.hw-column') ? layoutRect(selected.parentElement!,scale).left : -Infinity)
  const candidates = tileElements(root,'.hw-text[data-priority=required],.hw-stepper,.hw-stepper button,.hw-value,.hw-cell,.hw-grid,.hw-modifier,.hw-control,.hw-row,.hw-column,.hw-decoration[data-outside],[data-overflow="true"]')
  for (const child of candidates) {
    if (!visible(child)) continue
    // Rows of a list that loops (HAK-347) scroll through its clipped viewport on purpose: they are not overflow.
    if (child.closest('.hw-list-scroll')) continue
    // A date in words ends in an ellipsis as text does (style.css); like text that isn't required, that is not overflow.
    if (child.matches('.hw-value[data-words]') && child.scrollWidth > child.clientWidth && layoutRect(child,scale).right <= box.right + 1) continue
    const control = child.matches('.hw-control,.hw-stepper button')
    const r = child.matches('[data-trim]') ? trimmedBox(child,scale) : layoutRect(child,scale)
    // Expanded pseudo-elements contribute scroll extent even when the visual box fits.
    // Their true bounds are checked independently against the widget and neighbouring targets.
    // A bled descendant overflows its containers on purpose (doc 24); it is still checked against the tile itself.
    // Text trimmed to cap height (HAK-286) keeps its untrimmed line as scroll extent; its box is checked, not the line.
    // So does an overlay placed beside its node (HAK-288): it is checked as its own candidate.
    // Its own scroll extent is not overflow either: wide tracking hangs its last letter space past the box on purpose.
    // A scene draws art that may reach past its stack into the tile's inset (a dial's ticks); its box is checked against
    // the tile as its own candidate.
    const containsHit = control || child.matches('[data-trim],.hw-decoration[data-outside]') ||
      !!child.querySelector('.hw-stepper button,.hw-control,.hw-modifier[data-op="bleed"],[data-trim],.hw-decoration[data-outside],.hw-scene')
    const over = start !== undefined && !containsHit && child.matches('.hw-row,.hw-column') && selected!.contains(child) ? start-r.left : 0
    const dx = Math.max(0,over,box.left-r.left,r.right-box.right,containsHit ? 0 : child.scrollWidth-child.clientWidth)
    // Tight text's line box sits inside its face's ascent and descent; the .1em of ink room above and below hangs into
    // its neighbours and takes no layout space (HAK-459), so its scroll extent may pass the line box by that much. So
    // does one line of any text set closer than its face (Google Sans Code at the 1.1 an arranged style sets): its
    // glyphs' boxes reach past the line box without being clipped.
    const ink = child.matches(tightText) || child.matches(oneLineText) ? 0.2*parseFloat(getComputedStyle(child).fontSize) : 0
    const dy = Math.max(0,box.top-r.top,r.bottom-box.bottom,containsHit ? 0 : child.scrollHeight-child.clientHeight-ink)
    if (dx > 1 || dy > 1 || (control && unreachable(child,scale)) || child.dataset.overflow === 'true' || child.dataset.impossible === 'true') {
      if (status === 'ok') {
        status = 'REQUIRED_OVERFLOW'
        path = child.closest<HTMLElement>('[data-path]')?.dataset.path ?? path
      }
      required.width = Math.max(required.width,available.width+dx)
      required.height = Math.max(required.height,available.height+dy)
    }
  }
  // Units cut short drop out whole (unit-run.tsx). That still fits, but fitting first tries removing optional content.
  const short = tileElements(root,'.hw-unit-run').filter(run => visible(run) &&
    run.firstElementChild!.getBoundingClientRect().width - run.getBoundingClientRect().width > 0.5*scale).length
  return {status,path,available,required,alternative:Number(selected?.dataset.choice ?? 0),removed,short,attempts:Number(root.dataset.attempts ?? 1)}
}

/** The smallest a picture may get before it no longer reads as one, in units. */
const smallestPicture = 8

/**
 * Content that is there but drawn at no size, which overflow can't show: a picture squeezed to a sliver, or words, a
 * chart or a list in a box with no width or height (HAK-624). Only the fit check asks; a display draws what it can.
 * `names: false` lets text narrow to nothing: beside a name at its longest, other text gives way by design (doc 37).
 */
export function collapsedContent(root:HTMLElement, {names = true}:{names?:boolean} = {}) {
  const scale = screenScale(root)
  const unit = parseFloat(getComputedStyle(root).getPropertyValue('--u')) || 1
  return tileElements(root,'.hw-image,.hw-text,.hw-value,.hw-chart,.hw-scene,.hw-columns,.hw-list').flatMap(el => {
    if (!visible(el) || el.closest('.hw-list-scroll,[aria-hidden="true"]')) return []
    if (el.matches('.hw-text,.hw-value') && !el.textContent?.trim()) return []
    if (el.matches('.hw-columns,.hw-list') && el.dataset.total === '0') return []
    const {width,height} = layoutRect(el,scale)
    const least = el.matches('.hw-image') ? smallestPicture*unit : 0.5
    const narrow = width < least && (names || !el.matches('.hw-text,.hw-value'))
    return narrow || height < least ? [{path:el.closest<HTMLElement>('[data-path]')?.dataset.path ?? '',width,height,required:least}] : []
  })
}

/** Keep one ordered fit group per fitting context. Never search subsets. */
export function fitContents(root:HTMLElement, budget:number) {
  fitOnce(root,budget)
  matchCopies(root)
}

function fitOnce(root:HTMLElement, budget:number) {
  const choices = tileElements(root,'[data-choice]')
  const removable = tileElements(root,'[data-priority]')
    .filter(e => !e.closest('.hw-list')).reverse()
  const items = ['optional','preferred'].flatMap(p=>removable.filter(e=>e.dataset.priority===p))
  let attempts = 0
  delete root.dataset.fitBudget
  for (let i=0; i<Math.max(1,choices.length); i++) {
    for (const el of choices) el.hidden = Number(el.dataset.choice) !== i
    for (const item of items) delete item.dataset.fitRemoved
    // Doc 37: a layout that fits only by dropping a unit is kept as a fallback while removing optional content is tried,
    // so "64% · 3,000 K" becomes "64%", not "64 · 3,000 K".
    let fallback: HTMLElement[]|undefined
    for (const candidate of [undefined,...items]) {
      if (candidate && !visible(candidate)) continue
      if (attempts >= budget) {
        root.dataset.fitBudget = 'true'
        return
      }
      if (candidate) candidate.dataset.fitRemoved = 'true'
      root.dataset.attempts = String(++attempts)
      const report = inspectLayout(root)
      if (report.status === 'ok') {
        if (!report.short) return
        fallback ??= items.filter(item => item.dataset.fitRemoved)
      }
    }
    if (fallback) {
      for (const item of items) if (!fallback.includes(item)) delete item.dataset.fitRemoved
      return
    }
  }
}
