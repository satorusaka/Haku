import { useLayoutEffect, type RefObject } from 'react'
import { capsulePath } from '../capsule.ts'
import { layoutRect } from './measure.ts'

/**
 * Concentric corners for v3 authors (Linear doc 31 §2b, after SwiftUI's ConcentricRectangle and v2's ADR-032 amendment).
 * A node with `clip('concentric')` takes its container's corner minus its inset from the container's edges, the same
 * on every corner (a bled node, flush with an edge, per corner), with a floor of 4 (scaled like every radius). Its container is the nearest concentric ancestor, or the tile. A scene
 * group with `clip: 'tile'` is clipped to the same shape at the scene's own box. The host does this after layout, from
 * measured boxes, so padding, bleed, grids and fitting all count without the author doing any arithmetic.
 */

/** Radii in CSS px: top-left, top-right, bottom-right, bottom-left. */
export type Corners = [number, number, number, number]
export interface Box { left: number; top: number; width: number; height: number }

/**
 * The four corners of `child` inside a container with `outer` corners, floored. An inset child takes one even radius:
 * each container corner minus the child's inset (its distance to the nearest edge), so a cover inset 10 from three edges
 * of a 4×1 tile is rounded alike on all four corners, not only on the corners facing the tile's edge (HAK-355). A child
 * flush with an edge (bled) follows the container per corner instead: its corner minus that corner's farther edge.
 */
export function concentricCorners(child: Box, container: Box, outer: Corners, floor: number): Corners {
  const left = Math.max(0, child.left - container.left), top = Math.max(0, child.top - container.top)
  const right = Math.max(0, container.left + container.width - child.left - child.width)
  const bottom = Math.max(0, container.top + container.height - child.top - child.height)
  const inset = Math.min(left, top, right, bottom)
  const corner = inset >= 0.5
    ? (radius: number) => Math.max(floor, radius - inset)
    : (radius: number, a: number, b: number) => Math.max(floor, radius - Math.max(a, b))
  const radii: Corners = [corner(outer[0], left, top), corner(outer[1], right, top), corner(outer[2], right, bottom), corner(outer[3], left, bottom)]
  // Like CSS, never let two corners overlap along a side.
  const fit = (sum: number, side: number) => sum > 0 ? side / sum : 1
  const scale = Math.min(1, fit(radii[0] + radii[1], child.width), fit(radii[3] + radii[2], child.width),
    fit(radii[0] + radii[3], child.height), fit(radii[1] + radii[2], child.height))
  return radii.map(r => r * scale) as Corners
}

const fixed = (n: number) => Number(n.toFixed(2))

/**
 * A rectangle with the given corners as SVG path data. `squircle` follows CSS `corner-shape: squircle` (a superellipse
 * with exponent 4), drawn as a short polyline per corner; otherwise each corner is a circular arc.
 */
export function cornerPath({ left: x, top: y, width: w, height: h }: Box, [tl, tr, br, bl]: Corners, squircle: boolean): string {
  const corner = (cx: number, cy: number, r: number, from: number): string => {
    if (r <= 0) return `L ${fixed(cx + r * Math.cos(from))} ${fixed(cy + r * Math.sin(from))}`
    if (!squircle) {
      const end = from + Math.PI / 2
      return `A ${fixed(r)} ${fixed(r)} 0 0 1 ${fixed(cx + r * Math.cos(end))} ${fixed(cy + r * Math.sin(end))}`
    }
    const steps = 12
    const points: string[] = []
    for (let i = 1; i <= steps; i++) {
      const t = from + (Math.PI / 2) * i / steps
      const c = Math.cos(t), s = Math.sin(t)
      points.push(`${fixed(cx + r * Math.sign(c) * Math.abs(c) ** 0.5)} ${fixed(cy + r * Math.sign(s) * Math.abs(s) ** 0.5)}`)
    }
    return 'L ' + points.join(' L ')
  }
  return [
    `M ${fixed(x + tl)} ${fixed(y)}`, `L ${fixed(x + w - tr)} ${fixed(y)}`, corner(x + w - tr, y + tr, tr, -Math.PI / 2),
    `L ${fixed(x + w)} ${fixed(y + h - br)}`, corner(x + w - br, y + h - br, br, 0),
    `L ${fixed(x + bl)} ${fixed(y + h)}`, corner(x + bl, y + h - bl, bl, Math.PI / 2),
    `L ${fixed(x)} ${fixed(y + tl)}`, corner(x + tl, y + tl, tl, Math.PI), 'Z',
  ].join(' ')
}

// In the tile's own px: radii and clip paths are tile units, whatever zoom the tile is shown at.
const rect = (element: Element): Box => {
  const { left, top, width, height } = layoutRect(element)
  return { left, top, width, height }
}

interface Shape { box: Box; corners: Corners; capsule: boolean }

/**
 * Resolves every concentric corner and tile clip in a tile, after layout and on resize. `unit` is CSS px per reference
 * px of radius (zoom × corner scale × squircle boost), so the floor of 4 scales like every other radius.
 */
export function useConcentric(tile: RefObject<HTMLElement | null>, { unit, squircle, capsule, bare }: { unit: number; squircle: boolean; capsule: boolean; bare: boolean }) {
  useLayoutEffect(() => {
    const root = tile.current
    if (!root) return
    const update = () => {
      const floor = 4 * unit
      const box = rect(root)
      // Bare tiles have no edge to follow: everything takes the floor. A capsule's ends are half its short side.
      const radius = bare ? floor : capsule ? Math.min(box.width, box.height) / 2 : 16 * unit
      const shapes = new Map<Element, Shape>([[root, { box, corners: [radius, radius, radius, radius], capsule: capsule && !bare }]])
      const shapeOf = (element: Element): Shape => {
        const container = element.parentElement?.closest('[data-concentric], .hv3')
        return (container && shapes.get(container)) ?? shapes.get(root)!
      }
      // Document order puts every container before what it holds.
      for (const element of Array.from(root.querySelectorAll<HTMLElement>('[data-concentric]'))) {
        const own = rect(element)
        const parent = shapeOf(element)
        if (parent.capsule) {
          // Inside a capsule, concentric is fully round; a continuous capsule's content follows its outline too.
          element.style.borderRadius = '9999px'
          element.style.clipPath = root.hasAttribute('data-continuous') && Math.abs(own.width - own.height) >= 1
            ? `path("${capsulePath(own.width, own.height)}")` : ''
          const half = Math.min(own.width, own.height) / 2
          shapes.set(element, { box: own, corners: [half, half, half, half], capsule: true })
          continue
        }
        const corners = concentricCorners(own, parent.box, parent.corners, floor)
        element.style.borderRadius = corners.map(r => fixed(r) + 'px').join(' ')
        element.style.clipPath = ''
        shapes.set(element, { box: own, corners, capsule: false })
      }
      // Scene groups clipped to the tile: the same shape at the scene's box, in the scene's own units.
      for (const clip of Array.from(root.querySelectorAll<SVGClipPathElement>('clipPath[data-tile-clip]'))) {
        const svg = clip.ownerSVGElement
        const path = clip.querySelector('path')
        const matrix = svg?.getScreenCTM()
        if (!svg || !path || !matrix) continue
        const parent = shapeOf(svg)
        const own = rect(svg)
        // Paths are drawn in px from the scene's top-left corner, then mapped into the scene's view box.
        const local = { left: 0, top: 0, width: own.width, height: own.height }
        const d = parent.capsule ? capsulePath(own.width, own.height)
          : cornerPath(local, concentricCorners(own, parent.box, parent.corners, floor), squircle)
        path.setAttribute('d', d)
        const m = matrix.inverse().translate(own.left, own.top)
        path.setAttribute('transform', `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(n => Number(n.toFixed(4))).join(' ')})`)
      }
    }
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : undefined
    observer?.observe(root)
    document.fonts?.addEventListener('loadingdone', update)
    return () => { observer?.disconnect(); document.fonts?.removeEventListener('loadingdone', update) }
  })
}
