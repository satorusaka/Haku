// A tile that glides from one size to the next, for hosts that let someone change it: Studio's editor and Haku's website.
import { Component, createRef, type ReactNode, type RefObject } from 'react'
import { resizeDuration } from './motion-tokens.ts'

export type WidgetResizeProps = {
  /** The tile's size in cells, such as `4x2`. Only a change of this glides, not a change of zoom or grid. */
  footprint: string
  /** An element that shares the tile's box, such as a selection frame with a resize handle, and follows its edges. */
  follow?: RefObject<HTMLElement | null>
  children: ReactNode
}

type Box = { width: number; height: number; radius: number; shape: string }
type Leaving = { box: Box; surface: HTMLElement; shadow: string; content: HTMLElement; opacity: number; filter: string }
type Run = { shell: HTMLElement; surfaces: HTMLElement; layers: HTMLElement[]; animations: Animation[]; tile: HTMLElement; release: () => void }

/** A spring that starts fast and settles with barely any overshoot, as `linear()` stops: x is time, 0 to 1. */
export function springStops(count = 40) {
  const damping = 0.86, speed = 9.5, damped = speed * Math.sqrt(1 - damping ** 2)
  const at = (t: number) => 1 - Math.exp(-damping * speed * t) * (Math.cos(damped * t) + damping * speed / damped * Math.sin(damped * t))
  // The last stop lands on 1 exactly.
  return Array.from({ length: count + 1 }, (_, index) => index === count ? 1 : Number(at(index / count).toFixed(4)))
}
const spring = `linear(${springStops().join(', ')})`
const easing = () => CSS.supports('transition-timing-function', 'linear(0, 1)') ? spring : 'cubic-bezier(0.23, 1, 0.32, 1)'
/** The glide's time and curve as a CSS transition's, for what a host moves along with it. */
export const resizeTransition = () => `${resizeDuration}ms ${easing()}`

/** The tile's box and corner. A capsule's corner is its real one, half its short side, so it can glide to another. */
function boxOf(tile: HTMLElement): Box {
  const style = getComputedStyle(tile)
  const width = parseFloat(style.width), height = parseFloat(style.height)
  return { width, height, radius: Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2),
    shape: style.getPropertyValue('corner-shape') || 'round' }
}

/** A picture of an element as it is drawn now. */
function copy(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement
  for (const part of [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('[id], [style*="view-transition-name"]'))]) {
    part.removeAttribute('id')
    part.style.viewTransitionName = ''
  }
  clone.removeAttribute('data-resizing')
  return clone
}

const pictures = '.hw-artwork, .hw-backdrop'

/**
 * A tile taken apart. The surface is what fills it edge to edge: its paint and rim, a control's face, the artwork, a
 * backdrop. It stretches with the box. The layout is everything on it.
 */
function apart(tile: HTMLElement) {
  const surface = tile.cloneNode(false) as HTMLElement, content = copy(tile)
  for (const name of ['id', 'data-continuous', 'data-path', 'data-resizing']) surface.removeAttribute(name)
  surface.classList.add('hw-resize-surface')
  Array.from(tile.children).forEach((child, index) => {
    if (!(child instanceof HTMLElement)) return
    const twin = content.children[index] as HTMLElement
    if (child.matches(pictures)) {
      surface.append(copy(child))
      twin.style.display = 'none'
    } else if (child.matches('.hw-control') && Math.abs(child.offsetWidth - tile.offsetWidth) < 4 && Math.abs(child.offsetHeight - tile.offsetHeight) < 4) {
      const face = child.cloneNode(false) as HTMLElement
      face.removeAttribute('id')
      face.classList.add('hw-resize-face')
      surface.append(face)
      twin.classList.add('hw-resize-faceless')
    }
  })
  return { surface, content }
}

/** The surfaces of a glide as they are drawn now, as one. */
function flatten(surfaces: HTMLElement) {
  const flat = copy(surfaces), parts = `.hw-resize-surface, ${pictures}`
  const drawn = surfaces.querySelectorAll<HTMLElement>(parts)
  flat.querySelectorAll<HTMLElement>(parts).forEach((part, index) => {
    const { opacity, filter, transform } = getComputedStyle(drawn[index]!)
    Object.assign(part.style, { opacity, filter, transform })
  })
  flat.classList.add('hw-resize-surface')
  return flat
}

/** The pill that casts a capsule's shadow, beside it. */
const pillOf = (tile: HTMLElement) => tile.previousElementSibling?.matches('.hw-capsule-shadow') ? tile.previousElementSibling : null
/** The shadows a tile casts, without those inside it, which are part of its surface. */
const castShadow = (tile: HTMLElement) =>
  getComputedStyle(tile.hasAttribute('data-continuous') && pillOf(tile) || tile).boxShadow.split(/,(?![^(]*\))/).filter(shadow => !shadow.includes('inset')).join(',') || 'none'

/**
 * Glides the tile inside it to a new size. The box springs from the old size to the new one while the old layout
 * blurs away and the new one comes into focus, both stretched to the box as it moves. The surfaces under them dissolve
 * from one to the other, so a layout with a picture behind it doesn't show it before the glide gets there. The tile itself takes its new size
 * at once, hidden under these copies until they are done, so nothing is laid out or fitted during the glide. A resize
 * during a glide carries on from the box as drawn. Under reduced motion the box changes at once and the layouts crossfade.
 */
export class WidgetResize extends Component<WidgetResizeProps> {
  private root = createRef<HTMLDivElement>()
  private run: Run | undefined

  private tile() {
    return Array.from(this.root.current?.querySelectorAll<HTMLElement>('.hw') ?? []).find(element => !element.closest('.hw-resize-shell'))
  }

  // Before React changes the tile: what it looks like at the old size, or part way through the last glide.
  getSnapshotBeforeUpdate(before: WidgetResizeProps): Leaving | null {
    if (before.footprint === this.props.footprint) return null
    // Marked before anything changes, so a host's own transitions for the glide apply to the change itself.
    this.root.current?.setAttribute('data-gliding', '')
    const run = this.run, tile = this.tile()
    if (run) {
      const seen = run.layers.map(layer => ({ layer, opacity: Number(getComputedStyle(layer).opacity) })).sort((a, b) => b.opacity - a.opacity)[0]!
      const content = seen.layer.firstElementChild as HTMLElement | null
      if (content) return { box: boxOf(run.shell), surface: flatten(run.surfaces), shadow: getComputedStyle(run.shell).boxShadow, content: copy(content), opacity: seen.opacity, filter: getComputedStyle(seen.layer).filter }
    }
    return tile ? { box: boxOf(tile), ...apart(tile), shadow: castShadow(tile), opacity: 1, filter: 'blur(0px)' } : null
  }

  componentDidUpdate(before: WidgetResizeProps, _state: unknown, leaving: Leaving | null) {
    if (before.footprint === this.props.footprint) return
    this.stop()
    const tile = this.tile()
    if (leaving && tile && typeof tile.animate === 'function') this.start(tile, leaving)
    if (this.run) this.root.current?.setAttribute('data-gliding', '')
    else this.root.current?.removeAttribute('data-gliding')
  }

  componentWillUnmount() { this.stop() }

  private start(tile: HTMLElement, { box: from, surface: before, shadow, content, opacity, filter }: Leaving) {
    const to = boxOf(tile), cast = castShadow(tile)
    if (!from.width || !from.height || !to.width || !to.height) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = reduced ? to : from
    // The shell is the box: it casts the shadow, blurs what is behind it and clips the rest.
    const shell = tile.cloneNode(false) as HTMLElement
    for (const name of ['id', 'data-continuous', 'data-path']) shell.removeAttribute(name)
    shell.setAttribute('aria-hidden', 'true')
    shell.inert = true
    shell.classList.add('hw-resize-shell')
    const surfaces = document.createElement('div'), after = apart(tile).surface
    surfaces.className = 'hw-resize-surfaces'
    surfaces.append(before, after)
    shell.append(surfaces)
    const layer = (box: Box) => {
      const element = document.createElement('div')
      element.className = 'hw-resize-layer'
      element.style.width = box.width + 'px'
      element.style.height = box.height + 'px'
      shell.append(element)
      return element
    }
    const old = { width: parseFloat(content.style.width) || from.width, height: parseFloat(content.style.height) || from.height }
    const out = layer({ ...from, ...old }), into = layer(to)
    out.append(content)
    tile.after(shell)
    tile.setAttribute('data-resizing', '')
    pillOf(tile)?.setAttribute('data-resizing', '')

    const blur = `blur(${(Math.min(from.height, to.height) / 9).toFixed(1)}px)`
    const timing = { duration: resizeDuration, easing: easing(), fill: 'both' } as const
    const edges = (box: Box) => ({ width: box.width + 'px', height: box.height + 'px' })
    const corner = (box: Box) => ({ borderRadius: box.radius + 'px', ...(CSS.supports('corner-shape', 'round') ? { cornerShape: box.shape } : {}) })
    const scale = (box: Box, size: { width: number; height: number }) => ({ transform: `scale(${box.width / size.width}, ${box.height / size.height})` })
    const main = shell.animate([{ ...edges(start), ...corner(start), boxShadow: shadow }, { ...edges(to), ...corner(to), boxShadow: cast }] as Keyframe[], timing)
    const animations = [main]
    // Two surfaces add up to one all the way through (`plus-lighter`), so nothing behind the tile shows between them.
    const dissolve = (options: KeyframeAnimationOptions) => animations.push(
      before.animate([{ opacity: 1 }, { opacity: 0 }], options), after.animate([{ opacity: 0 }, { opacity: 1 }], options))
    let focus = (_picture: Element) => {}
    if (reduced) {
      const fade = { duration: resizeDuration / 2, easing: 'linear', fill: 'both' } as const
      dissolve(fade)
      animations.push(out.animate([{ opacity }, { opacity: 0 }], fade), into.animate([{ opacity: 0 }, { opacity: 1 }], fade))
    } else {
      dissolve({ duration: resizeDuration * 0.7, delay: resizeDuration * 0.08, easing: 'ease-in-out', fill: 'both' })
      // A picture changes focus with its layout, a little larger while it is soft so its edges stay outside the box.
      const soft = { filter: blur, transform: 'scale(1.15)' }, sharp = { filter: 'blur(0px)', transform: 'scale(1)' }
      for (const picture of Array.from(before.querySelectorAll(pictures))) {
        const { filter, transform } = getComputedStyle(picture)
        animations.push(picture.animate([{ filter: filter === 'none' ? sharp.filter : filter, transform }, soft], { duration: resizeDuration * 0.5, easing: 'linear', fill: 'both' }))
      }
      focus = picture => animations.push(picture.animate([soft, sharp], { duration: resizeDuration * 0.75, delay: resizeDuration * 0.1, easing: 'ease-out', fill: 'both' }))
      after.querySelectorAll(pictures).forEach(focus)
      animations.push(
        out.animate([scale(from, old), scale(to, old)], timing), into.animate([scale(from, to), scale(to, to)], timing),
        out.animate([{ opacity, filter }, { opacity: opacity * 0.6, filter: blur, offset: 0.55 }, { opacity: 0, filter: blur }],
          { duration: resizeDuration * 0.5, easing: 'linear', fill: 'both' }),
        into.animate([{ opacity: 0, filter: blur }, { opacity: 0.6, filter: blur, offset: 0.4 }, { opacity: 1, filter: 'blur(0px)' }],
          { duration: resizeDuration * 0.65, delay: resizeDuration * 0.2, easing: 'ease-out', fill: 'both' }))
      const follow = this.props.follow?.current
      if (follow) animations.push(follow.animate([edges(from), edges(to)], { ...timing, fill: 'none' }))
    }
    // The new layout is copied a frame later, once it has been fitted to its size, and again if it changes after that,
    // such as a chart that draws once it knows its size. Its surface keeps up too: artwork loads, and then colours it.
    const show = () => {
      frame = 0
      const { surface, content: layout } = apart(tile)
      into.replaceChildren(layout)
      for (const { name, value } of Array.from(surface.attributes)) after.setAttribute(name, value)
      const drawn = Array.from(after.children), next = Array.from(surface.children)
      if (drawn.length === next.length && drawn.every((part, index) => part.isEqualNode(next[index]!))) return
      after.replaceChildren(...next)
      const from = animations.length
      after.querySelectorAll(pictures).forEach(focus)
      for (const animation of animations.slice(from)) animation.currentTime = main.currentTime
    }
    let frame = requestAnimationFrame(show)
    const changes = new MutationObserver(() => { frame ||= requestAnimationFrame(show) })
    changes.observe(tile, { subtree: true, childList: true, characterData: true, attributes: true })
    const run: Run = { shell, surfaces, layers: [out, into], animations, tile, release: () => { changes.disconnect(); cancelAnimationFrame(frame) } }
    this.run = run
    main.onfinish = () => { if (this.run === run) this.stop() }
  }

  private stop() {
    const run = this.run
    if (!run) return
    this.run = undefined
    run.release()
    for (const animation of run.animations) animation.cancel()
    run.shell.remove()
    run.tile.removeAttribute('data-resizing')
    pillOf(run.tile)?.removeAttribute('data-resizing')
    this.root.current?.removeAttribute('data-gliding')
  }

  render() { return <div ref={this.root} className="hw-resize">{this.props.children}</div> }
}
