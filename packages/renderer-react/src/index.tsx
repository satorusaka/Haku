import type { ReactNode } from 'react'
import { gridRect } from '@haku/contracts'
import { StyledSurface } from './v2/surface.tsx'
import { defaultDisplayStyle, type DisplayStyle } from './v2/style.ts'
import type { GridProfile, V1CommandRequest, V1Configuration } from '@haku/contracts'

export type DisplayIntent = Pick<V1CommandRequest, 'instanceId' | 'inputKey' | 'action' | 'args'>
/** A command's local state: the requested value, whether it's still sending, and an outcome tag with its tone (display-runtime.md). */
export type LightFeedback = { requested?: boolean; pending?: boolean; message?: string; tone?: StatusTone }
export type StatusTone = 'neutral' | 'warning' | 'danger'

/** The tone a status tag takes: stale and unconfirmed states warn, failures are dangers, the rest are neutral. */
export function statusTone(status: string, feedback?: LightFeedback): StatusTone {
  if (feedback?.message) return feedback.tone ?? 'neutral'
  return status === 'Stale' ? 'warning' : 'neutral'
}

type Page = V1Configuration['pages'][number]
type Layout = NonNullable<Page['layouts']['landscape']>
export type DisplayWidget = Page['widgets'][number]

/** A display surface in the given style; by default the reference style (Solid, Dark, 100%). */
export function DisplaySurface({ theme, style, children }: { theme?: 'dark' | 'light'; style?: DisplayStyle; children: ReactNode }) {
  const resolved = style ?? { ...defaultDisplayStyle, ...(theme ? { appearance: theme } : {}) }
  return <StyledSurface style={resolved}>{children}</StyledSurface>
}

export function DisplayGrid({ page, layout, profile, renderWidget }: {
  page: Page
  layout: Layout | undefined
  profile: GridProfile
  renderWidget: (widget: DisplayWidget, rows: number, cols: number) => ReactNode
}) {
  const widgets = new Map(page.widgets.map(widget => [widget.id, widget]))
  const placements = [...(layout?.placements ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  return <section className="hd-grid" aria-label={page.name} style={{
    width: profile.widthCssPx, height: profile.heightCssPx, backgroundColor: page.background?.type === 'solid' ? page.background.color : undefined,
  }}>
    {placements.map(placement => {
      const widget = widgets.get(placement.instanceId)
      if (!widget) return null
      const { x, y, width, height } = gridRect(profile, placement)
      return <div key={widget.id} className="hd-placement" style={{ left: x, top: y, width, height }}>
        {renderWidget(widget, placement.rows, placement.cols)}
      </div>
    })}
  </section>
}


export { WidgetV2, resolveColor } from './v2/widget.tsx'
export type { WidgetIntent } from './v2/widget.tsx'
export { StyledSurface, useDisplayStyle } from './v2/surface.tsx'
export { defaultDisplayStyle, referenceCellPitch, styleVariables, tintColor, typeRoles } from './v2/style.ts'
export type { Appearance, DisplayStyle, RenderingMode, Surface, TypeRole } from './v2/style.ts'
export { evaluate } from './v2/expressions.ts'
