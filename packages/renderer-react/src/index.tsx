import type { CSSProperties, ReactNode } from 'react'
import { gridPitch, gridRect } from '@haku/contracts'
import { DisplayBackground, useBackdropTone, type BackgroundImageUrl } from './v2/background.tsx'
import { StyleContext, StyledSurface, useDisplayStyle } from './v2/surface.tsx'
import { defaultDisplayStyle, styleVariables, type DisplayStyle } from './v2/style.ts'
import type { GridProfile, V1Background, V1CommandRequest, V1Configuration } from '@haku/contracts'

export type DisplayIntent = Pick<V1CommandRequest, 'instanceId' | 'inputKey' | 'action' | 'args'>
/** A command's local state: the requested value, whether it's still sending, and an outcome tag with its tone (display-runtime.md). */
/**
 * A widget's command state. `requested` is a switch's asked-for state; `intent` is the latest action asked for while a
 * command for it is in flight or queued, so controls and lines show what was asked for until the device settles it.
 */
/**
 * What a widget's commands are doing (optimistic rendering). `intents` and `failures` are kept per action, keyed by
 * `feedbackKey`, so two changes in flight (fan, then swing, in the More drawer) each show; `message` and `tone` are the
 * latest outcome, which the tile's state line shows. `requested` is the state a toggle asked for.
 */
export type LightFeedback = {
  requested?: boolean; pending?: boolean; message?: string; tone?: StatusTone
  intents?: Record<string, { inputKey: string; action: string; args: Record<string, unknown> }>
  failures?: Record<string, { message: string; tone?: StatusTone }>
}
/** The key of one action's intent and failure in LightFeedback: `<input>/<action>`, as the display keys its grants. */
export const feedbackKey = (inputKey: string, action: string) => `${inputKey}/${action}`
/**
 * A widget's feedback seen by one control: only its own action's intent, and its own failure as the message. A
 * control lets go of its held value when its own command finishes or fails, not another's.
 */
export function feedbackFor(feedback: LightFeedback | undefined, inputKey: string, action: string): LightFeedback | undefined {
  if (!feedback) return undefined
  const key = feedbackKey(inputKey, action)
  const intent = feedback.intents?.[key]
  const failure = feedback.failures?.[key]
  if (!intent && !failure) return undefined
  return {
    ...(intent ? { intents: { [key]: intent } } : {}),
    ...(failure ? { message: failure.message, ...(failure.tone ? { tone: failure.tone } : {}) } : {}),
    ...(feedback.pending && intent ? { pending: true } : {}),
  }
}
/**
 * The on/off state a toggle asked for and is waiting on. With per-action intents (the display's command lanes) it is the
 * toggle's own intent, so a drawer toggle never lights the tile's switch; feedback without intents (a fixture, the
 * single-command path) gives `requested`.
 */
export function requestedFor(feedback: LightFeedback | undefined, inputKey: string, action: string): boolean | undefined {
  if (!feedback?.intents) return feedback?.requested
  const values = Object.values(feedback.intents[feedbackKey(inputKey, action)]?.args ?? {})
  return values.length === 1 && typeof values[0] === 'boolean' ? values[0] : undefined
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

export function DisplayGrid({ page, layout, profile, renderWidget, background = page.background, backdrop = background, imageUrl, transparent, backgroundPaused }: {
  page: Page
  layout: Layout | undefined
  profile: GridProfile
  renderWidget: (widget: DisplayWidget, rows: number, cols: number) => ReactNode
  /** The background to show: the page's, or the display default when the page has none. */
  background?: V1Background | null
  /**
   * The background the widgets are seen on, when it is drawn behind the grid instead (`transparent`): bare tiles take
   * their text colours from it (ADR-032 amendment, bare tiles). The grid's own background by default.
   */
  backdrop?: V1Background | null
  /** Loads image backgrounds; without it they show the canvas colour. */
  imageUrl?: BackgroundImageUrl
  /** Leaves the canvas unpainted, for a background drawn behind the grid instead. */
  transparent?: boolean
  /** Holds a shader background on its frame while the page moves or is off screen. */
  backgroundPaused?: boolean
}) {
  const widgets = new Map(page.widgets.map(widget => [widget.id, widget]))
  const placements = [...(layout?.placements ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  // The grid sets the cell pitch (ADR-028): type, spacing and touch targets scale with this profile's cells.
  const surface = useDisplayStyle()
  const tone = useBackdropTone(backdrop, imageUrl, surface)
  const style = { ...surface, cellPitch: gridPitch(profile), backdrop: tone }
  return <StyleContext.Provider value={style}><section className="hd-grid" aria-label={page.name} data-transparent={transparent || undefined} style={{
    ...styleVariables(style) as CSSProperties,
    width: profile.widthCssPx, height: profile.heightCssPx,
  }}>
    <DisplayBackground background={background} sizeCssPx={Math.max(profile.widthCssPx, profile.heightCssPx)} imageUrl={imageUrl} paused={backgroundPaused} />
    {/* A Full Page page's one widget fills the screen (doc 29); renderWidget gets 0×0 for it. */}
    {page.fullPage && widgets.get(page.fullPage.instanceId) && <div className="hd-placement" style={{ left: 0, top: 0, width: profile.widthCssPx, height: profile.heightCssPx }}>
      {renderWidget(widgets.get(page.fullPage.instanceId)!, 0, 0)}
    </div>}
    {!page.fullPage && placements.map(placement => {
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
export { clockTime, displayFirstWeekday, householdFormats, type DisplayFormats } from './v2/formats.ts'
export type { WidgetIntent } from './v2/widget.tsx'
export { StyledSurface, useDisplayStyle } from './v2/surface.tsx'
export { DisplayBackground, useBackdropTone } from './v2/background.tsx'
export type { BackgroundImageUrl } from './v2/background.tsx'
export { backdropTone, keyRamp, renditionWidth, shaderAnimates, shaderFallback, shaderFrame } from './v2/background.ts'
export { defaultDisplayStyle, referenceCellPitch, squircleCornerBoost, styleVariables, supportsSquircleCorners, tintColor, typeRoles } from './v2/style.ts'
export type { Appearance, DisplayStyle, RenderingMode, Surface, TypeRole } from './v2/style.ts'
export { evaluate } from './v2/expressions.ts'
export { segmentedOptionCounts } from './v2/segmented.tsx'
/** The Material Symbols the renderer bundles, by name, and Studio's suggested icons (ADR-037). */
export { iconData, iconsVersion, namedIcons as bundledIcons, registerIcons, subscribeIcons } from './v2/icons.ts'
export { suggestedIcons } from './v2/icon-sources.ts'
export type { BundledIconName, IconData, IconWeight } from './v2/icons.ts'
export { HakuIcon } from './v2/haku-icon.tsx'
