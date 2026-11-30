import type { ReactNode } from 'react'
import { gridRect } from '@haku/contracts'
import type { GridProfile, V1CommandRequest, V1Configuration, V1RuntimeWidgetState } from '@haku/contracts'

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

export function DisplaySurface({ theme = 'dark', children }: { theme?: 'dark' | 'light'; children: ReactNode }) {
  return <div data-haku-display-theme="" data-theme={theme}>{children}</div>
}

export function DisplayGrid({ page, layout, profile, renderWidget }: {
  page: Page
  layout: Layout | undefined
  profile: GridProfile
  renderWidget: (widget: DisplayWidget, rows: number) => ReactNode
}) {
  const widgets = new Map(page.widgets.map(widget => [widget.id, widget]))
  const placements = [...(layout?.placements ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  return <section className="hd-grid" aria-label={page.name} style={{
    width: profile.widthCssPx, height: profile.heightCssPx, backgroundColor: page.background?.color,
  }}>
    {placements.map(placement => {
      const widget = widgets.get(placement.instanceId)
      if (!widget) return null
      const { x, y, width, height } = gridRect(profile, placement)
      return <div key={widget.id} className="hd-placement" style={{ left: x, top: y, width, height }}>
        {renderWidget(widget, placement.rows)}
      </div>
    })}
  </section>
}

export function LightWidget({ widget, rows, state, feedback, onIntent }: {
  widget: DisplayWidget
  rows: number
  state?: V1RuntimeWidgetState
  feedback?: LightFeedback
  onIntent?: (intent: DisplayIntent) => void
}) {
  const label = typeof widget.settings.label === 'string' && widget.settings.label.trim() ? widget.settings.label : 'Light'
  const light = state?.inputs.light
  const report = light && light.availability !== 'unavailable' && 'isOn' in light.value ? light.value : undefined
  const granted = state?.availableActions.some(action => action.inputKey === 'light' && action.action === 'setPower') ?? false
  const isOn = feedback?.requested ?? report?.isOn ?? false
  const available = Boolean(widget.bindings.light) && report !== undefined
  const ready = available && light?.availability === 'ready' && feedback?.requested === undefined
  const status = !widget.bindings.light ? 'Setup' : !available ? 'No data' : light?.availability === 'stale'
    ? 'Stale' : feedback?.pending ? 'Sending' : !granted ? 'Read-only' : undefined
  // Brightness (ADR-024): dimmable lights show their level while on, and a 12-step meter unless the setting hides it.
  const level = report && 'level' in report && typeof report.level === 'number' && isOn && feedback?.requested === undefined ? report.level : undefined
  const value = available ? (isOn ? (level !== undefined ? `${level}%` : 'On') : 'Off') : '—'
  const meter = widget.settings.showLevelMeter !== false && available && (level !== undefined || !isOn)
    ? <span aria-hidden className="hd-light-meter">{Array.from({ length: 12 }, (_, index) =>
      <span key={index} data-lit={level !== undefined && index < Math.round(level / 100 * 12)} />)}</span> : null
  return <article className="hd-light" data-compact={rows === 1} data-stale={light?.availability === 'stale'}
    aria-label={label}>
    <div className="hd-light-header">
      <span className="hd-light-label" title={label}>{label}</span>
      <span aria-hidden className="hd-light-led" data-lit={available && isOn && light?.availability === 'ready'} />
    </div>
    {onIntent && granted ? <button className="hd-light-well" type="button" role="switch"
      aria-label={`${label} power`} aria-checked={isOn} disabled={!ready}
      onClick={() => {
        if (ready) onIntent({ instanceId: widget.id, inputKey: 'light', action: 'setPower', args: { isOn: !isOn } })
      }}>
      <span>{value}</span>{meter}
    </button> : <div className="hd-light-well" role="status"><span>{value}</span>{meter}</div>}
    {(feedback?.message || status) && <span className="hd-light-status" role="status"
      data-tone={statusTone(feedback?.message ?? status ?? '', feedback)}>{feedback?.message ?? status}</span>}
  </article>
}

export { PackageWidget } from './package-widget.tsx'
export { WidgetV2, resolveColor } from './v2/widget.tsx'
export type { WidgetIntent } from './v2/widget.tsx'
export { StyledSurface } from './v2/surface.tsx'
export { defaultDisplayStyle, referenceCellPitch, styleVariables, tintColor, typeRoles } from './v2/style.ts'
export type { Appearance, DisplayStyle, RenderingMode, Surface, TypeRole } from './v2/style.ts'
export { evaluate } from './v2/expressions.ts'
