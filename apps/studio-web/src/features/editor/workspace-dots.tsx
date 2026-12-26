import type { CSSProperties, Ref } from "react"
import type { Viewport } from "@xyflow/react"

/** The space between dots at 100%, as in editor.css. */
const step = 16

/** Where the dots sit for a viewport: the pattern repeats, so they never move further than one step. */
export function dotsTransform({ x, y, zoom }: Viewport) {
  const size = step * zoom
  const offset = (value: number) => Math.round((((value % size) + size) % size) * 100) / 100
  return `translate(${offset(x)}px, ${offset(y)}px)`
}

/**
 * The dots behind the pages. They are a layer of their own that slides with the canvas: moving a background instead makes
 * Safari draw every dot again for each step of a pan (HAK-700).
 */
export function WorkspaceDots({ ref, viewport }: { ref?: Ref<HTMLDivElement>; viewport?: Viewport }) {
  return <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    <div ref={ref} className="editor-dots" style={viewport && { transform: dotsTransform(viewport), "--editor-zoom": viewport.zoom } as CSSProperties} />
  </div>
}
