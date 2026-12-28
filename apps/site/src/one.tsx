import { StyledSurface, defaultDisplayStyle } from '@haku/renderer-react'
import { WidgetResize } from '@haku/renderer-react/widgets'
import { Live, defaultLook, type Look, type Tile } from './haku'

export const solid: Look = { ...defaultLook, surface: 'solid' }
export const GAP = 8

/** A widget by itself at a grid size. */
export function One({
  w,
  id,
  cols,
  rows,
  pitch,
  look = solid,
  inert,
  days,
  report,
}: {
  report?: Tile['report']
  w: string
  id: string
  cols: number
  rows: number
  pitch: number
  look?: Look
  inert?: boolean
  days?: boolean
}) {
  const width = cols * pitch - GAP,
    height = rows * pitch - GAP
  return (
    <StyledSurface style={{ ...defaultDisplayStyle, surface: look.surface, keyColor: look.keyColor, appearance: look.theme, rendering: look.tinted ? 'tinted' : 'fullColor' } as never}>
      <div style={{ width, height }}>
        <WidgetResize footprint={cols + 'x' + rows}>
          <Live
            tile={{ w, days, report }}
            id={id}
            footprint={cols + 'x' + rows}
            look={look}
            width={width}
            height={height}
            pitch={pitch}
            inert={inert}
          />
        </WidgetResize>
      </div>
    </StyledSurface>
  )
}
