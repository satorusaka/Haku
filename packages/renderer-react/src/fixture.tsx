import { useState } from 'react'
import { referenceProfile } from '@haku/contracts'
import type { V1Configuration, V1RuntimeWidgetState } from '@haku/contracts'
import { DisplayGrid, DisplaySurface, LightWidget } from './index.tsx'

const light = {
  id: '00000000-0000-4000-8000-000000000001',
  definitionId: '00000000-0000-4000-8000-000000000002',
  settings: { label: 'Kitchen light' },
  bindings: { light: '00000000-0000-4000-8000-000000000003' },
}

const page: V1Configuration['pages'][number] = {
  id: 'kitchen-home', name: 'Kitchen', background: null, widgets: [light],
  layouts: { landscape: { type: 'grid', placements: [{ instanceId: light.id, col: 0, row: 0, cols: 2, rows: 2 }] } },
}

/**
 * A calibrated 800 × 480 page with one controllable Kitchen light whose power is simulated locally.
 * The Display Runtime serves it at `/display/fixture` and Studio's gallery embeds it, so both render
 * the same widget for parity checks without a server.
 */
export function LightFixture() {
  const [isOn, setIsOn] = useState(false)
  const state: V1RuntimeWidgetState = {
    instanceId: light.id,
    inputs: { light: { availability: 'ready', receivedAt: '2026-11-19T04:00:00.000Z', value: { isOn } } },
    availableActions: [{ inputKey: 'light', action: 'setPower' }],
  }
  return <DisplaySurface>
    <DisplayGrid page={page} profile={referenceProfile} layout={page.layouts.landscape}
      renderWidget={(widget, rows) => <LightWidget widget={widget} rows={rows} state={state}
        onIntent={intent => setIsOn(Boolean(intent.args.isOn))} />} />
  </DisplaySurface>
}
