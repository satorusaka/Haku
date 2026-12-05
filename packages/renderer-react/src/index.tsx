import type { CSSProperties, ReactNode } from 'react'
import { gridPitch, gridRect } from '@haku/contracts'
import { DisplayBackground, type BackgroundImageUrl } from './v2/background.tsx'
import { StyleContext, StyledSurface, useDisplayStyle } from './v2/surface.tsx'
import { defaultDisplayStyle, styleVariables, type DisplayStyle } from './v2/style.ts'
import type { GridProfile, V1Background, V1CommandRequest, V1Configuration } from '@haku/contracts'

export type DisplayIntent = Pick<V1CommandRequest, 'instanceId' | 'inputKey' | 'action' | 'args'>
/** A command's local state: the requested value, whether it's still sending, and an outcome tag with its tone (display-runtime.md). */
/**
 * A widget's command state. `requested` is a switch's asked-for state; `intent` is the latest action asked for while a
 * command for it is in flight or queued, so controls and lines show what was asked for until the device settles it.
 */
export type LightFeedback = {
  requested?: boolean; pending?: boolean; message?: string; tone?: StatusTone
  intent?: { inputKey: string; action: string; args: Record<string, unknown> }
}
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

export function DisplayGrid({ page, layout, profile, renderWidget, background = page.background, imageUrl, transparent }: {
  page: Page
  layout: Layout | undefined
  profile: GridProfile
  renderWidget: (widget: DisplayWidget, rows: number, cols: number) => ReactNode
  /** The background to show: the page's, or the display default when the page has none. */
  background?: V1Background | null
  /** Loads image backgrounds; without it they show the canvas colour. */
  imageUrl?: BackgroundImageUrl
  /** Leaves the canvas unpainted, for a background drawn behind the grid instead. */
  transparent?: boolean
}) {
  const widgets = new Map(page.widgets.map(widget => [widget.id, widget]))
  const placements = [...(layout?.placements ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  // The grid sets the cell pitch (ADR-028): type, spacing and touch targets scale with this profile's cells.
  const surface = useDisplayStyle()
  const style = { ...surface, cellPitch: gridPitch(profile) }
  return <StyleContext.Provider value={style}><section className="hd-grid" aria-label={page.name} data-transparent={transparent || undefined} style={{
    ...styleVariables(style) as CSSProperties,
    width: profile.widthCssPx, height: profile.heightCssPx,
  }}>
    <DisplayBackground background={background} sizeCssPx={Math.max(profile.widthCssPx, profile.heightCssPx)} imageUrl={imageUrl} />
    {placements.map(placement => {
      const widget = widgets.get(placement.instanceId)
      if (!widget) return null
      const { x, y, width, height } = gridRect(profile, placement)
      return <div key={widget.id} className="hd-placement" style={{ left: x, top: y, width, height }}>
        {renderWidget(widget, placement.rows, placement.cols)}
      </div>
    })}
  </section></StyleContext.Provider>
}


export { WidgetV2, resolveColor } from './v2/widget.tsx'
export type { WidgetIntent } from './v2/widget.tsx'
export { StyledSurface, useDisplayStyle } from './v2/surface.tsx'
export { DisplayBackground } from './v2/background.tsx'
export type { BackgroundImageUrl } from './v2/background.tsx'
export { keyRamp, renditionWidth, shaderAnimates, shaderFallback, shaderFrame } from './v2/background.ts'
export { defaultDisplayStyle, referenceCellPitch, styleVariables, tintColor, typeRoles } from './v2/style.ts'
export type { Appearance, DisplayStyle, RenderingMode, Surface, TypeRole } from './v2/style.ts'
export { evaluate } from './v2/expressions.ts'
export { segmentedOptionCounts } from './v2/segmented.tsx'
/** The Haku icon set (v2IconNames): Material Symbols Rounded outline and fill paths, for Studio's icon choices. */
export { namedIcons as displayIcons } from './v2/icons.ts'
export type { ChromeIconName, IconWeight } from './v2/icons.ts'
export { HakuIcon } from './v2/haku-icon.tsx'
