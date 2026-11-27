import type { ReactNode } from 'react'
import type { V1RuntimeInputState, V1RuntimeWidgetState, V1WidgetNode, V1WidgetPackage } from '@haku/contracts'
import type { DisplayIntent, DisplayWidget, LightFeedback } from './index.tsx'

type Context = {
  widget: DisplayWidget
  manifest: V1WidgetPackage
  state?: V1RuntimeWidgetState
  feedback?: LightFeedback
  onIntent?: (intent: DisplayIntent) => void
  compact: boolean
}

function settingText(context: Context, key: string) {
  const value = context.widget.settings[key] ?? context.manifest.settingDefaults[key]
  return value === null || value === undefined ? '' : String(value)
}

function input(context: Context, key: string): V1RuntimeInputState | undefined {
  return context.widget.bindings[key] ? context.state?.inputs[key] : undefined
}

function fieldValue(context: Context, key: string, field: string): string {
  const current = input(context, key)
  if (!current || current.availability === 'unavailable') return '—'
  const value = (current.value as Record<string, unknown> | null)?.[field]
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1)
  return typeof value === 'string' && value ? value : '—'
}

/** The unit that belongs after a numeric reading, when the input supplies one. */
function unit(context: Context, key: string) {
  const current = input(context, key)
  const value = current && current.availability !== 'unavailable' ? (current.value as Record<string, unknown> | null)?.unit : undefined
  return typeof value === 'string' ? value : ''
}

function renderNode(node: V1WidgetNode, context: Context, path: string): ReactNode {
  switch (node.type) {
    case 'stack':
      return <div key={path} className="hd-pkg-stack">{node.children.map((child, index) => renderNode(child, context, `${path}.${index}`))}</div>
    case 'text': {
      const text = settingText(context, node.setting)
      return text ? <span key={path} className="hd-pkg-text" title={text}>{text}</span> : null
    }
    case 'value': {
      // A unit node is shown with the value it belongs to, so skip a standalone `unit` field.
      if (node.field === 'unit') return null
      const shown = fieldValue(context, node.input, node.field)
      const suffix = shown !== '—' && node.field === 'value' ? unit(context, node.input) : ''
      return <div key={path} className="hd-pkg-value" role="status">
        <span>{shown}</span>{suffix && <small>{suffix}</small>}
      </div>
    }
    case 'powerControl': {
      const current = input(context, node.input)
      const report = current && current.availability !== 'unavailable' ? (current.value as { isOn?: unknown } | null) : null
      const isOn = context.feedback?.requested ?? report?.isOn === true
      const granted = context.state?.availableActions.some(action => action.inputKey === node.input && action.action === node.action) ?? false
      const ready = current?.availability === 'ready' && context.feedback?.requested === undefined
      const label = settingText(context, 'label') || context.manifest.title
      if (!context.onIntent || !granted) return null
      return <button key={path} type="button" role="switch" className="hd-pkg-power" aria-label={`${label} power`}
        aria-checked={isOn} disabled={!ready}
        onClick={() => {
          if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { isOn: !isOn } })
        }}>{isOn ? 'On' : 'Off'}</button>
    }
  }
}

/** Status shown in the corner: setup, missing data, staleness, a pending command, or read-only control. */
function status(context: Context) {
  const keys = Object.keys(context.manifest.inputs)
  if (keys.some(key => !context.widget.bindings[key])) return 'Setup'
  const inputs = keys.map(key => context.state?.inputs[key])
  if (inputs.some(current => !current || current.availability === 'unavailable')) return 'No data'
  if (inputs.some(current => current?.availability === 'stale')) return 'Stale'
  if (context.feedback?.pending) return 'Sending'
  const controls = Object.entries(context.manifest.inputs).filter(([, capability]) => capability === 'light.power.v1').map(([key]) => key)
  if (controls.length && !controls.some(key => context.state?.availableActions.some(action => action.inputKey === key))) return 'Read-only'
  return undefined
}

/**
 * Renders any declarative widget package: a tile with the package's node tree, using the Display theme.
 * It reads settings and live input values only, so Studio previews and the kiosk draw the same widget.
 */
export function PackageWidget({ widget, manifest, rows, cols = 2, state, feedback, onIntent }: {
  widget: DisplayWidget
  manifest: V1WidgetPackage
  rows: number
  cols?: number
  state?: V1RuntimeWidgetState
  feedback?: LightFeedback
  onIntent?: (intent: DisplayIntent) => void
}) {
  const context: Context = { widget, manifest, state, feedback, onIntent, compact: rows === 1 || cols === 1 }
  const label = settingText(context, 'label') || manifest.title
  const note = feedback?.message ?? status(context)
  const stale = Object.keys(manifest.inputs).some(key => state?.inputs[key]?.availability === 'stale')
  return <article className="hd-pkg" aria-label={label} data-compact={context.compact} data-stale={stale}>
    {renderNode(manifest.root, context, 'root')}
    {note && <span className="hd-light-status" role="status">{note}</span>}
  </article>
}
