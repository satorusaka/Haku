import { useCallback, useRef } from 'react'

/**
 * Continuous capsules (ADR-032, 6 December 2026). A capsule's ends stay true circles of half its short side, but the
 * straight edge bends into each circle through a short transition, so the curvature grows from zero instead of jumping
 * to the circle's, as iOS draws its capsules. Each quarter is a cubic Bézier transition then a circular arc. The four
 * constants were least-squares fitted to a native iOS capsule by oubble/corners (MIT,
 * https://github.com/oubble/corners), within 0.5 px: the transition starts λ·R past the circle's tangent point, meets
 * the cap φ radians from its top, with edge- and cap-side handles h₀·R and h₁·R. The curve stays inside the circular
 * pill everywhere (at most 0.02·R in, at the shoulders), so the pill's shadow and clipping still fit around it.
 */
const runout = 0.4154
const junction = 0.5976
const edgeHandle = 0.2591
const capHandle = 0.3102

type Point = [number, number]
const fixed = (value: number) => Number(value.toFixed(2))
/** The continuous outline lies at most 0.02·R inside the round pill; the shadow pill sits a little further in. */
const shadowInset = 0.025

/**
 * The outline of a continuous capsule filling a `width` × `height` box, inset by `inset` on every side, as SVG path
 * data. A tall box draws the same curve turned on its side. Below an aspect ratio of 1 + λ the transitions shrink
 * together, so a square is an exact circle. `drop` moves the whole outline down by that many pixels.
 */
export function capsulePath(width: number, height: number, inset = 0, drop = 0): string {
  const tall = height > width
  const long = (tall ? height : width) - 2 * inset
  const short = (tall ? width : height) - 2 * inset
  const r = short / 2
  const room = Math.max(0, Math.min(1, (long - short) / (2 * runout * r)))
  const lambda = runout * room
  const phi = junction * room
  // One quarter in the long-axis frame, from the straight edge to the end's middle: left end, top half.
  const p0: Point = [r + lambda * r, 0]
  const p1: Point = [p0[0] - edgeHandle * r * room, 0]
  const j: Point = [r - r * Math.sin(phi), r - r * Math.cos(phi)]
  // The fitted cap-side handle lands a hair (0.001·R) past the edge; held on it, so the curve never pokes out.
  const p2: Point = [j[0] + capHandle * r * room * Math.cos(phi), Math.max(0, j[1] - capHandle * r * room * Math.sin(phi))]
  const point = ([x, y]: Point, flipX: boolean, flipY: boolean): string => {
    const u = inset + (flipX ? long - x : x), v = inset + (flipY ? short - y : y)
    const [px, py] = tall ? [v, u] : [u, v]
    return `${fixed(px)} ${fixed(py + drop)}`
  }
  const arc = `A ${fixed(r)} ${fixed(r)} 0 0 ${tall ? 0 : 1}`
  // Clockwise for a wide box (the transposed tall box runs anticlockwise, which a fill doesn't mind).
  return [
    `M ${point(p0, false, false)}`, `L ${point(p0, true, false)}`,
    `C ${point(p1, true, false)} ${point(p2, true, false)} ${point(j, true, false)}`, `${arc} ${point([0, r], true, false)}`,
    `${arc} ${point(j, true, true)}`, `C ${point(p2, true, true)} ${point(p1, true, true)} ${point(p0, true, true)}`,
    `L ${point(p0, false, true)}`, `C ${point(p1, false, true)} ${point(p2, false, true)} ${point(j, false, true)}`,
    `${arc} ${point([0, r], false, true)}`, `${arc} ${point(j, false, false)}`,
    `C ${point(p2, false, false)} ${point(p1, false, false)} ${point(p0, false, false)}`, 'Z',
  ].join(' ')
}

/** The tile's clip: the continuous capsule. */
export function capsuleClip(width: number, height: number): string {
  return `path("${capsulePath(width, height)}")`
}

/** The glass rim: a ring between the capsule and the same capsule `width` in from it. */
export function capsuleRim(width: number, height: number, rimWidth: number): string {
  return `path(evenodd, "${capsulePath(width, height)} ${capsulePath(width, height, rimWidth)}")`
}

/**
 * The top highlight: the sliver between the capsule and the same capsule `drop` lower, the continuous form of an
 * `inset 0 1px` shadow. The sliver it also leaves below the tile is cut by the tile's own clip.
 */
export function capsuleHighlight(width: number, height: number, drop = 1): string {
  return `path(evenodd, "${capsulePath(width, height)} ${capsulePath(width, height, 0, drop)}")`
}

/**
 * A ref for a capsule tile that keeps its continuous outline fitted to its size. It sets --{prefix}-capsule-clip and
 * --{prefix}-capsule-rim (and --{prefix}-capsule-highlight) on the element (the stylesheet applies them under [data-continuous]); a square (a 1×1 circle)
 * and any element that isn't a capsule are left alone. v2 tiles use the prefix hd2, v3 tiles hv3.
 *
 * The clip would cut the tile's shadow and focus ring away, and a clip that spared everything outside the round pill
 * left a hairline of the pill's own anti-aliased edge floating past the shoulders. So the shadow is drawn by the
 * .{prefix}-capsule-shadow element the widget renders just before the tile, underneath it: an empty round pill inset by
 * shadowInset·R, so that its shadow starts inside the continuous outline everywhere and leaves no unshaded crescent at
 * the shoulders. The strip under the tile's edge is too thin to show through the glass.
 */
export function useContinuousCapsule(enabled: boolean, prefix: 'hd2' | 'hv3' = 'hd2') {
  const observer = useRef<ResizeObserver | null>(null)
  return useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!element || !enabled || typeof ResizeObserver === 'undefined') return
    const fit = () => {
      const width = element.offsetWidth, height = element.offsetHeight
      if (!width || !height || Math.abs(width - height) < 1) {
        element.removeAttribute('data-continuous')
        return
      }
      const rim = parseFloat(getComputedStyle(element).getPropertyValue(`--${prefix}-rim-width`)) || 1.5
      element.style.setProperty(`--${prefix}-capsule-clip`, capsuleClip(width, height))
      element.style.setProperty(`--${prefix}-capsule-rim`, capsuleRim(width, height, rim))
      element.style.setProperty(`--${prefix}-capsule-highlight`, capsuleHighlight(width, height))
      const shadow = element.previousElementSibling
      if (shadow instanceof HTMLElement && shadow.classList.contains(`${prefix}-capsule-shadow`)) {
        const inset = fixed(shadowInset * Math.min(width, height) / 2)
        Object.assign(shadow.style, {
          left: `${element.offsetLeft + inset}px`, top: `${element.offsetTop + inset}px`,
          width: `${width - 2 * inset}px`, height: `${height - 2 * inset}px`,
        })
      }
      element.setAttribute('data-continuous', '')
    }
    fit()
    observer.current = new ResizeObserver(fit)
    observer.current.observe(element)
    // React 19 calls this instead of the ref with null. Turning the capsule off (a bare tile) leaves no stale clip.
    return () => {
      observer.current?.disconnect()
      observer.current = null
      element.removeAttribute('data-continuous')
    }
  }, [enabled, prefix])
}
