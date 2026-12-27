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
type Leaving = { box: Box; content: HTMLElement; opacity: number; filter: string }
type Run = { shell: HTMLElement; layers: HTMLElement[]; animations: Animation[]; tile: HTMLElement; release: () => void }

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

/**
 * Glides the tile inside it to a new size. The surface springs from the old box to the new one while the old layout
 * blurs away and the new one comes into focus, both stretched to the box as it moves. The tile itself takes its new size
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
      if (content) return { box: boxOf(run.shell), content: copy(content), opacity: seen.opacity, filter: getComputedStyle(seen.layer).filter }
    }
    return tile ? { box: boxOf(tile), content: copy(tile), opacity: 1, filter: 'blur(0px)' } : null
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

  private start(tile: HTMLElement, { box: from, content, opacity, filter }: Leaving) {
    const to = boxOf(tile)
    if (!from.width || !from.height || !to.width || !to.height) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = reduced ? to : from
    // The new tile's surface without its content.
    const shell = tile.cloneNode(false) as HTMLElement
    shell.removeAttribute('id')
    shell.removeAttribute('data-continuous')
    shell.removeAttribute('data-path')
    shell.setAttribute('aria-hidden', 'true')
    shell.inert = true
    shell.classList.add('hw-resize-shell')
    // What fills the tile edge to edge belongs to the surface: a control's face, the artwork, a backdrop. It stretches
    // with the box and stays sharp, so the blur above it has no soft edge of its own.
    for (const child of Array.from(tile.children)) {
      if (child instanceof HTMLElement && child.matches('.hw-control, .hw-artwork, .hw-backdrop')
        && Math.abs(child.offsetWidth - to.width) < 2 && Math.abs(child.offsetHeight - to.height) < 2) {
        const face = child.matches('.hw-control') ? child.cloneNode(false) as HTMLElement : copy(child)
        face.classList.add('hw-resize-face')
        shell.append(face)
      }
    }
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

    const blur = `blur(${(Math.min(from.height, to.height) / 9).toFixed(1)}px)`
    const timing = { duration: resizeDuration, easing: easing(), fill: 'both' } as const
    const edges = (box: Box) => ({ width: box.width + 'px', height: box.height + 'px' })
    const corner = (box: Box) => ({ borderRadius: box.radius + 'px', ...(CSS.supports('corner-shape', 'round') ? { cornerShape: box.shape } : {}) })
    const scale = (box: Box, size: { width: number; height: number }) => ({ transform: `scale(${box.width / size.width}, ${box.height / size.height})` })
    const main = shell.animate([{ ...edges(start), ...corner(start) }, { ...edges(to), ...corner(to) }] as Keyframe[], timing)
    const animations = [main]
    if (reduced) {
      const fade = { duration: resizeDuration / 2, easing: 'linear', fill: 'both' } as const
      animations.push(out.animate([{ opacity }, { opacity: 0 }], fade), into.animate([{ opacity: 0 }, { opacity: 1 }], fade))
    } else {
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
    // such as a chart that draws once it knows its size.
    const show = () => { frame = 0; into.replaceChildren(copy(tile)) }
    let frame = requestAnimationFrame(show)
    const changes = new MutationObserver(() => { frame ||= requestAnimationFrame(show) })
    changes.observe(tile, { subtree: true, childList: true, characterData: true, attributes: true })
    const run: Run = { shell, layers: [out, into], animations, tile, release: () => { changes.disconnect(); cancelAnimationFrame(frame) } }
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
    this.root.current?.removeAttribute('data-gliding')
  }

  render() { return <div ref={this.root} className="hw-resize">{this.props.children}</div> }
}
