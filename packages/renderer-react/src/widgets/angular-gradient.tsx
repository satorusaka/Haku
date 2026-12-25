import type { WidgetScenePaintStop, WidgetSceneStopOpacity } from '@haku/contracts/widgets'
import { angularSliceList } from './angular-slices.ts'

const n = (value: number) => Number(value.toFixed(4))
const at = (opacity: WidgetSceneStopOpacity | undefined, dark: boolean) => typeof opacity === 'object' ? opacity[dark ? 'dark' : 'light'] : opacity ?? 1

/**
 * SVG has no angular gradient, so this is a pattern of thin flat slices: a paint server like the other two, which fills,
 * strokes and text take. The slices are drawn without antialiasing, so each pixel belongs to exactly one of them and no
 * seam shows between two, even where they are see-through. (CSS `conic-gradient` in a pattern draws nothing in Chromium
 * or WebKit.)
 */
export function AngularGradient({ id, center, start = 0, sweep = 360, stops, color, dark, width, height }: {
  id: string; center: [number, number]; start?: number; sweep?: number; stops: WidgetScenePaintStop[]
  color: (name: string) => string; dark: boolean; width: number; height: number
}) {
  const [cx, cy] = center
  // One tile reaches the farthest corner of the drawing from the centre, so it holds however a group around it turns.
  const radius = Math.hypot(Math.max(Math.abs(cx), Math.abs(width - cx)), Math.max(Math.abs(cy), Math.abs(height - cy)))
  const reach = radius * Math.SQRT2 * 1.01, turn = sweep < 0 ? -1 : 1
  const point = (degrees: number) => {
    const angle = (start + turn * degrees) * Math.PI / 180
    return `${n(reach * Math.cos(angle))} ${n(reach * Math.sin(angle))}`
  }
  return <pattern id={id} patternUnits="userSpaceOnUse" x={cx - radius} y={cy - radius} width={radius * 2} height={radius * 2}>
    <g transform={`translate(${n(radius)} ${n(radius)})`} shapeRendering="crispEdges">
      {angularSliceList(stops, sweep).map(({ from, to, a, b, mix }, i) => {
        const opacity = at(a[2], dark) + (at(b[2], dark) - at(a[2], dark)) * mix
        const fill = a[1] === b[1] ? color(a[1]) : `color-mix(in srgb, ${color(b[1])} ${n(mix * 100)}%, ${color(a[1])})`
        return opacity <= 0 ? null : <path key={i} d={`M0 0L${point(from)}L${point(to)}Z`} fill={fill} fillOpacity={n(opacity)}/>
      })}
    </g>
  </pattern>
}
