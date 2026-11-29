import { useState } from 'react'
import { referenceProfile } from '@haku/contracts'
import type { V1Configuration, V1RuntimeWidgetState } from '@haku/contracts'
import { DisplayGrid, DisplaySurface } from './index.tsx'
import { light as lightPackage } from './v2/fixture.tsx'
import { WidgetV2 } from './v2/widget.tsx'

const light = {
  id: '00000000-0000-4000-8000-000000000001',
  definitionId: '00000000-0000-4000-8000-000000000002',
  settings: { label: 'Kitchen light' },
  bindings: { light: '00000000-0000-4000-8000-000000000003' },
}

// Status tags side by side (display-runtime.md, R20): each keeps its own word and tone.
const tags = [
  { label: 'Stale', availability: 'stale' as const },
  { label: 'Failed', feedback: { message: 'Failed', tone: 'danger' as const } },
  { label: 'Mismatch', feedback: { message: 'Mismatch', tone: 'warning' as const } },
  { label: 'No reply', feedback: { message: 'No reply', tone: 'warning' as const } },
].map((tag, index) => ({
  ...tag,
  widget: { id: `00000000-0000-4000-8000-00000000010${index}`, definitionId: light.definitionId,
    settings: { label: tag.label }, bindings: { light: light.bindings.light } },
}))

const lightPlacement = { instanceId: light.id, col: 0, row: 0, cols: 2, rows: 2 }
const page: V1Configuration['pages'][number] = {
  id: 'kitchen-home', name: 'Kitchen', background: null, widgets: [light],
  layouts: { landscape: { type: 'grid', placements: [lightPlacement] } },
}
// The parity checks compare the Kitchen light alone; the status tags sit on their own page.
const tagPage: V1Configuration['pages'][number] = {
  ...page, widgets: [light, ...tags.map(tag => tag.widget)],
  layouts: { landscape: { type: 'grid', placements: [lightPlacement,
    ...tags.map((tag, index) => ({ instanceId: tag.widget.id, col: 2 + index * 2, row: 0, cols: 2, rows: 2 }))] } },
}

/**
 * A calibrated 800 × 480 page with one controllable Kitchen light whose power is simulated locally.
 * The Display Runtime serves it at `/display/fixture` and Studio's gallery embeds it, so both render
 * the same widget for parity checks without a server.
 */
export function LightFixture({ statusTags = false }: { statusTags?: boolean } = {}) {
  const [isOn, setIsOn] = useState(false)
  const state: V1RuntimeWidgetState = {
    instanceId: light.id,
    inputs: { light: { availability: 'ready', receivedAt: '2026-11-19T04:00:00.000Z', value: { isOn } } },
    availableActions: [{ inputKey: 'light', action: 'setPower' }],
  }
  return <DisplaySurface>
    <DisplayGrid page={statusTags ? tagPage : page} profile={referenceProfile} layout={(statusTags ? tagPage : page).layouts.landscape}
      renderWidget={(widget, rows, cols) => {
        const tag = tags.find(item => item.widget.id === widget.id)
        if (!tag) return <WidgetV2 widget={widget} manifest={lightPackage} cols={cols} rows={rows} state={state} onIntent={intent => setIsOn(Boolean(intent.args.isOn))} />
        const tagState: V1RuntimeWidgetState = { ...state, instanceId: widget.id, availableActions: [],
          inputs: { light: { availability: tag.availability ?? 'ready', receivedAt: '2026-11-19T04:00:00.000Z', value: { isOn: true } } } }
        return <WidgetV2 widget={widget} manifest={lightPackage} cols={cols} rows={rows} state={tagState} feedback={tag.feedback} />
      }} />
  </DisplaySurface>
}

export { PrimitivesFixture, StyleMatrixFixture } from './v2/fixture.tsx'
