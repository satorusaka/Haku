import { useEffect } from 'react'
import { DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'
import { generateGrid } from '@haku/contracts'
import { CalibrationDialog, type CalibrationState } from './calibration.tsx'

// /display/fixture?calibration draws the calibrate dialog on a screen whose shape the display has no layout for: a
// portrait display (820 × 1180) paired to this window. Add &switched or &added for the result, &same for a screen of
// the shape the display already has, and &light for the light appearance.
export function CalibrationFixture({ light, view }: { light: boolean; view: 'switch' | 'switched' | 'added' | 'same' }) {
  const appearance = light ? 'light' : 'dark'
  useEffect(() => { document.documentElement.dataset.hdUi = appearance }, [appearance])
  const bounds = { width: innerWidth, height: innerHeight }
  const screen = { widthCssPx: innerWidth, heightCssPx: innerHeight }
  const portrait = generateGrid({ widthCssPx: 820, heightCssPx: 1180 })!
  const here = generateGrid(screen)!
  const profiles = view === 'same' ? { landscape: { ...here, widthCssPx: here.widthCssPx - 40 } } : { portrait }
  const state: CalibrationState = view === 'switched' ? { kind: 'done', result: { profile: here, unplaced: 2, change: 'switched' } }
    : view === 'added' ? { kind: 'done', result: { profile: here, unplaced: 0, change: 'added' } } : { kind: 'idle' }
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance }}>
    <main className="react-display"><CalibrationDialog profiles={profiles} bounds={bounds} state={state} onUse={() => undefined} onClose={() => undefined} /></main>
  </DisplaySurface>
}
