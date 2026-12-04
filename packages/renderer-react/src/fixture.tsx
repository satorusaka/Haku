import { useState } from 'react'
import { generateGrid, referenceProfile } from '@haku/contracts'
import type { V1Background, V1Configuration, V1RuntimeWidgetState } from '@haku/contracts'
import { DisplayGrid, DisplaySurface } from './index.tsx'
import { defaultDisplayStyle, type Appearance, type Surface } from './v2/style.ts'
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

// A stand-in for an uploaded photo, so the fixture needs no server: a dusk sky over hills.
const photo = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 768">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#20304f"/><stop offset=".6" stop-color="#d9826b"/><stop offset="1" stop-color="#f3c58d"/></linearGradient></defs>
<rect width="1280" height="768" fill="url(#s)"/><circle cx="900" cy="470" r="70" fill="#ffe3b0"/>
<path d="M0 560 Q320 430 640 540 T1280 500 V768 H0Z" fill="#3b3550"/><path d="M0 650 Q400 560 820 640 T1280 620 V768 H0Z" fill="#1d1b2a"/></svg>`)

const backgrounds: { name: string; background: V1Background }[] = [
  { name: 'Solid', background: { type: 'solid', color: '#14324a' } },
  { name: 'Image, fill, 30% dim', background: { type: 'image', imageId: '00000000-0000-4000-8000-0000000000a1', fit: 'fill', focus: { x: 0.7, y: 0.6 }, dim: 30 } },
  { name: 'Mesh gradient', background: { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 } },
  { name: 'Grain gradient', background: { type: 'shader', preset: 'grainGradient', colors: null, speed: 1 } },
  { name: 'Warp', background: { type: 'shader', preset: 'warp', colors: null, speed: 1 } },
  { name: 'Dot orbit', background: { type: 'shader', preset: 'dotOrbit', colors: ['#0b0c0e', '#54d8f4', '#e8a33d'], speed: 1 } },
]
const smallProfile = generateGrid({ widthCssPx: 480, heightCssPx: 288 })!

/**
 * Every background kind behind a Kitchen light (HAK-127): `/display/fixture?backgrounds`, with `&light` for the light
 * appearance, `&glass` for the glass surface and `&lowPower` for still shaders and the smallest image.
 */
export function BackgroundsFixture({ appearance = 'dark', surface = 'solid', lowPower = false }: { appearance?: Appearance; surface?: Surface; lowPower?: boolean }) {
  const [isOn, setIsOn] = useState(true)
  const state: V1RuntimeWidgetState = {
    instanceId: light.id,
    inputs: { light: { availability: 'ready', receivedAt: '2026-11-19T04:00:00.000Z', value: { isOn, level: 64 } } },
    availableActions: [{ inputKey: 'light', action: 'setPower' }],
  }
  const style = { ...defaultDisplayStyle, appearance, surface, lowPower }
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, max-content)', gap: 16, padding: 16, background: '#000' }}>
    {backgrounds.map(({ name, background }) => <figure key={name} style={{ margin: 0 }}>
      <figcaption style={{ color: '#aaa', font: '12px system-ui', marginBottom: 6 }}>{name}</figcaption>
      <DisplaySurface style={style}>
        <DisplayGrid page={{ ...page, background }} profile={smallProfile} layout={page.layouts.landscape} imageUrl={() => photo}
          renderWidget={(widget, rows, cols) => <WidgetV2 widget={widget} manifest={lightPackage} cols={cols} rows={rows} state={state}
            onIntent={intent => setIsOn(Boolean(intent.args.isOn))} />} />
      </DisplaySurface>
    </figure>)}
  </div>
}

export { PrimitivesFixture, RangeFixture, StyleMatrixFixture } from './v2/fixture.tsx'
