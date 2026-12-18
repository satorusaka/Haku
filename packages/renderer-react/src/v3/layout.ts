import type { V3Track } from '@haku/contracts/v3'
import { layoutRect, screenScale } from './measure.ts'

type Need = { start:number; span:number; minimum:number; preferred:number }

/** One axis. Place shorter spans first, preserving source order at equal lengths. */
export function allocateTracks(tracks:V3Track[], needs:Need[], available:number, gap:number) {
  const sizes = tracks.map(track => track.kind === 'fixed' ? track.size : 0)
  const weights = tracks.map(track => track.kind === 'fixed' ? 0 : track.kind === 'flex' ? track.weight : 1)
  const free = () => available - gap*(tracks.length-1) - sizes.reduce((a,b) => a+b,0)
  let feasible = true
  const sorted = [...needs].sort((a,b) => a.span-b.span)
  for (const intrinsic of [false,true]) {
    for (const need of sorted) {
      const indices = Array.from({length:need.span},(_,i)=>need.start+i)
      const used = indices.reduce((sum,i)=>sum+sizes[i]!,gap*(need.span-1))
      const deficit = Math.max(0,(intrinsic ? need.preferred : need.minimum)-used)
      const eligible = indices.filter(i => !intrinsic || tracks[i]!.kind === 'intrinsic')
      const weight = eligible.reduce((sum,i)=>sum+weights[i]!,0)
      if (!weight && deficit && !intrinsic) feasible = false
      if (!weight) continue
      const growth = intrinsic ? Math.min(deficit,Math.max(0,free())) : deficit
      for (const i of eligible) sizes[i] = sizes[i]! + growth*weights[i]!/weight
    }
  }
  const weight = tracks.reduce((sum,t)=>sum+(t.kind === 'flex' ? t.weight : 0),0)
  const remaining = free()
  tracks.forEach((t,i) => {
    if (t.kind === 'flex' && remaining > 0) sizes[i] = sizes[i]! + remaining*t.weight/weight
  })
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
const tileElements = (root:Element, selector:string) => Array.from(root.querySelectorAll<HTMLElement>(selector))

/** Check against the tile bounds even for targets below the current viewport.
 * In the browser additionally verify the centre reaches the intended control. */
function hitBounds(el:HTMLElement, scale:number) {
  const r = layoutRect(el,scale)
  const width = Math.max(r.width,44), height = Math.max(r.height,44)
  return new DOMRect(r.x+(r.width-width)/2,r.y+(r.height-height)/2,width,height)
}
function unreachable(el:HTMLElement, box:DOMRect, scale:number) {
  const r = hitBounds(el,scale)
  // The hit test runs on screen, so it asks for the control's centre in screen px.
  const x = r.x*scale + r.width*scale/2
  const y = r.y*scale + r.height*scale/2
  // As with overflow, a shortfall under one pixel is the fractional zoom rounding, not a crowded target: two 44 px
  // targets laid out 44 px apart can come out 43.9 px apart at 75% (HAK-295 follow-up).
  if (Math.min(box.right,r.right)-Math.max(box.left,r.left) < 43 ||
      Math.min(box.bottom,r.bottom)-Math.max(box.top,r.top) < 43) return true
  const hit = el.ownerDocument.elementFromPoint?.(x,y)
  if (hit && hit.closest('.hv3') === el.closest('.hv3') && !el.contains(hit)) return true
  const root = el.closest('.hv3')
  if (!root) return true
  return tileElements(root,'.hv3-control,.hv3-stepper button').some(other=>{
    if (!(el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) || !visible(other)) return false
    // A range's corner chip sits above its own drag surface by design; the rest of the surface stays reachable.
    if (other.closest('.hv3-chip')?.parentElement === el.parentElement && el.parentElement?.classList.contains('hv3-control-frame')) return false
    const next = hitBounds(other,scale)
    const overlapX = Math.min(r.right,next.right)-Math.max(r.left,next.left)
    const overlapY = Math.min(r.bottom,next.bottom)-Math.max(r.top,next.top)
    return overlapX>1 && overlapY>1 && r.width-overlapX<43 && r.height-overlapY<43
  })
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

const tightText = ':is(.hv3-text,.hv3-value)[data-sized][data-leading="tight"]:not([data-trim])'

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
  const candidates = tileElements(root,'.hv3-text[data-priority=required],.hv3-stepper,.hv3-stepper button,.hv3-value,.hv3-cell,.hv3-grid,.hv3-modifier,.hv3-control,.hv3-row,.hv3-column,.hv3-decoration[data-outside],[data-overflow="true"]')
  for (const child of candidates) {
    if (!visible(child)) continue
    // Rows of a list that loops (HAK-347) scroll through its clipped viewport on purpose: they are not overflow.
    if (child.closest('.hv3-list-scroll')) continue
    const control = child.matches('.hv3-control,.hv3-stepper button')
    const r = control ? hitBounds(child,scale) : child.matches('[data-trim]') ? trimmedBox(child,scale) : layoutRect(child,scale)
    // Expanded pseudo-elements contribute scroll extent even when the visual box fits.
    // Their true bounds are checked independently against the widget and neighbouring targets.
    // A bled descendant overflows its containers on purpose (doc 24); it is still checked against the tile itself.
    // Text trimmed to cap height (HAK-286) keeps its untrimmed line as scroll extent; its box is checked, not the line.
    // So does an overlay placed beside its node (HAK-288): it is checked as its own candidate.
    const containsHit = control || child.matches('[data-trim]') ||
      !!child.querySelector('.hv3-stepper button,.hv3-control,.hv3-modifier[data-op="bleed"],[data-trim],.hv3-decoration[data-outside]')
    const dx = Math.max(0,box.left-r.left,r.right-box.right,containsHit ? 0 : child.scrollWidth-child.clientWidth)
    // Tight text's line box sits inside its face's ascent and descent; the .1em of ink room above and below hangs into
    // its neighbours and takes no layout space (HAK-459), so its scroll extent may pass the line box by that much.
    const ink = child.matches(tightText) ? 0.2*parseFloat(getComputedStyle(child).fontSize) : 0
    const dy = Math.max(0,box.top-r.top,r.bottom-box.bottom,containsHit ? 0 : child.scrollHeight-child.clientHeight-ink)
    if (dx > 1 || dy > 1 || (control && unreachable(child,box,scale)) || child.dataset.overflow === 'true' || child.dataset.impossible === 'true') {
      if (status === 'ok') {
        status = 'REQUIRED_OVERFLOW'
        path = child.closest<HTMLElement>('[data-path]')?.dataset.path ?? path
      }
      required.width = Math.max(required.width,available.width+dx)
      required.height = Math.max(required.height,available.height+dy)
    }
  }
  return {status,path,available,required,alternative:Number(selected?.dataset.choice ?? 0),removed,attempts:Number(root.dataset.attempts ?? 1)}
}

/** Keep one ordered fit group per fitting context. Never search subsets. */
export function fitContents(root:HTMLElement, budget:number) {
  const choices = tileElements(root,'[data-choice]')
  const removable = tileElements(root,'[data-priority]')
    .filter(e => !e.closest('.hv3-list')).reverse()
  const items = ['optional','preferred'].flatMap(p=>removable.filter(e=>e.dataset.priority===p))
  let attempts = 0
  delete root.dataset.fitBudget
  for (let i=0; i<Math.max(1,choices.length); i++) {
    for (const el of choices) el.hidden = Number(el.dataset.choice) !== i
    for (const item of items) delete item.dataset.fitRemoved
    for (const candidate of [undefined,...items]) {
      if (candidate && !visible(candidate)) continue
      if (attempts >= budget) {
        root.dataset.fitBudget = 'true'
        return
      }
      if (candidate) candidate.dataset.fitRemoved = 'true'
      root.dataset.attempts = String(++attempts)
      if (inspectLayout(root).status === 'ok') return
    }
  }
}
