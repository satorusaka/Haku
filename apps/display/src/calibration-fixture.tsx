import { useEffect } from 'react'
import { DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'
import { generateGrid, type V1Configuration } from '@haku/contracts'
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
  // One page with three widgets: too wide to all fit after a switch to landscape, small enough to fit with &same.
  const orientation = view === 'same' ? 'landscape' as const : 'portrait' as const
  const from = view === 'same' ? generateGrid({ widthCssPx: innerWidth + 200, heightCssPx: innerHeight })! : portrait
  const ids = ['a', 'b', 'c'].map(letter => `00000000-0000-4000-8000-00000000000${letter}`)
  const configuration: V1Configuration = {
    formatVersion: 1, defaultOrientation: orientation, profiles: { [orientation]: from }, homePageId: 'home', pageOrder: ['home'],
    pages: [{
      id: 'home', name: 'Home', background: null, widgets: ids.map(id => ({ id, definitionId: id, bindings: {}, settings: {} })),
      layouts: { [orientation]: { type: 'grid', placements: ids.map((instanceId, index) => view === 'same'
        ? { instanceId, col: [0, 2, from.cols - 2][index]!, row: 0, cols: 2, rows: 2 }
        : { instanceId, col: 0, row: index * 4, cols: from.cols, rows: 4 }) } },
    }],
  }
  const state: CalibrationState = view === 'switched' ? { kind: 'done', result: { live: true, profile: here, unplaced: 2, change: 'switched' } }
    : view === 'added' ? { kind: 'done', result: { live: true, profile: here, unplaced: 0, change: 'added' } } : { kind: 'idle' }
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance }}>
    <main className="react-display"><CalibrationDialog configuration={configuration} bounds={bounds} state={state} onUse={() => undefined} onClose={() => undefined} /></main>
  </DisplaySurface>
}
