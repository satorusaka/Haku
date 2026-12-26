import { useEffect, useRef, useState } from 'react'
import { displayV1 } from '@haku/browser/v1'
import { measureScreen } from './screen-bounds.ts'
import { calibratedConfiguration, generateGrid, leftOutWidgets, type GridProfile, type Orientation, type V1Calibration, type V1Configuration } from '@haku/contracts'

type Screen = { widthCssPx: number; heightCssPx: number }
type Profiles = Partial<Record<Orientation, GridProfile>>
/** For a screen of a new shape: move the pages to it, or keep both layouts. The server says which it did. */
export type CalibrationLayouts = 'switch' | 'add'
export type CalibrationState =
  | { kind: 'idle' | 'saving' }
  | { kind: 'done'; result: Pick<V1Calibration, 'live' | 'profile' | 'unplaced' | 'change'> }
  | { kind: 'failed'; message: string }

const names = { landscape: 'landscape', portrait: 'portrait' } as const
const shapeOf = (screen: Screen): Orientation => screen.widthCssPx >= screen.heightCssPx ? 'landscape' : 'portrait'
const size = (screen: Screen) => `${screen.widthCssPx} × ${screen.heightCssPx}`

/**
 * Calibrate screen (R15, ADR-028): corner marks and this screen's grid over the whole screen. When the screen's shape
 * has no layout yet but the other shape does, as when a portrait display is paired to a landscape screen, the dialog
 * says so and switches the display to the new shape; keeping both layouts is a deliberate second choice. The refitted
 * pages go live at once, so the dialog first says how many widgets won't fit (HAK-731).
 */
export function Calibration({ configuration, bounds, onClose }: {
  /** What the display shows now, if anything is published. */
  configuration?: V1Configuration; bounds: { width: number; height: number }; onClose: () => void
}) {
  const [state, setState] = useState<CalibrationState>({ kind: 'idle' })
  async function use(layouts: CalibrationLayouts) {
    setState({ kind: 'saving' })
    try {
      // Measured again now, so a rotation that just settled is what gets saved.
      const screen = measureScreen()
      const result = await displayV1.calibrate(Math.round(screen.width), Math.round(screen.height), layouts)
      setState({ kind: 'done', result })
    } catch (error) {
      setState({ kind: 'failed', message: error instanceof Error ? error.message : 'Calibration failed.' })
    }
  }
  return <CalibrationDialog configuration={configuration} bounds={bounds} state={state} onUse={layouts => void use(layouts)} onClose={onClose} />
}

export function CalibrationDialog({ configuration, bounds, state, onUse, onClose }: {
  configuration?: V1Configuration; bounds: { width: number; height: number }; state: CalibrationState
  onUse: (layouts: CalibrationLayouts) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const profiles: Profiles = configuration?.profiles ?? {}
  const screen = { widthCssPx: Math.round(bounds.width), heightCssPx: Math.round(bounds.height) }
  const shape = shapeOf(screen)
  const other: Orientation = shape === 'landscape' ? 'portrait' : 'landscape'
  const current = profiles[shape]
  // A new shape: the display has a layout only for the other one.
  const switching = !current && profiles[other] ? profiles[other] : undefined
  const grid = generateGrid(screen, (current ?? switching)?.zoom ?? 100)
  const matches = current && current.widthCssPx === screen.widthCssPx && current.heightCssPx === screen.heightCssPx
  const cell = grid ? { width: bounds.width / grid.cols, height: bounds.height / grid.rows } : undefined
  // The server refits the same pages the same way.
  const left = configuration && !matches ? leftOutWidgets(calibratedConfiguration(configuration, screen)?.leftOut ?? []) : 0
  const wontFit = left > 0 && <p>{left === 1 ? '1 widget won’t fit. It goes' : `${left} widgets won’t fit. They go`} to the work board in Studio.</p>
  const saving = state.kind === 'saving'
  const close = () => dialog.current?.close()

  let body: React.ReactNode
  if (state.kind === 'done') {
    const { live, profile, unplaced, change } = state.result
    const moved = unplaced > 0 ? ` ${unplaced === 1 ? '1 widget didn’t fit and is' : `${unplaced} widgets didn’t fit and are`} on the work board in Studio.` : ''
    body = <>
      <h2 id="react-display-calibration-title">{change === 'switched' ? `Switched to ${names[shape]}` : change === 'added' ? `Added a ${names[shape]} layout` : 'Screen saved'}</h2>
      <p>{change === 'switched'
        ? `Your pages moved from the ${names[other]} layout onto a ${profile.cols} × ${profile.rows} grid for ${size(profile)}. The ${names[other]} layout was removed.`
        : change === 'added'
          ? `Every page now has a ${names[shape]} layout too, on a ${profile.cols} × ${profile.rows} grid for ${size(profile)}. The ${names[other]} layout stays as it is.`
          : `Your pages now fit ${size(profile)}, a ${profile.cols} × ${profile.rows} grid.`}
        {moved}{!live && ' Publish in Studio to show it here.'}</p>
      <div className="react-display-settings-actions"><button type="button" autoFocus onClick={close}>Done</button></div>
    </>
  } else if (switching) {
    body = <>
      <h2 id="react-display-calibration-title">This screen is {names[shape]}</h2>
      <ShapeChange from={switching} to={screen} grid={grid} />
      <p>Your pages are laid out for {names[other]}. Switching moves them onto this screen’s grid.</p>
      {wontFit}
      {state.kind === 'failed' && <p role="alert">{state.message}</p>}
      <div className="react-display-settings-actions" data-stack>
        <button type="button" data-primary disabled={saving || !grid} onClick={() => onUse('switch')}>
          {saving ? 'Saving…' : `Switch to ${names[shape]}`}</button>
        <button type="button" disabled={saving || !grid} onClick={() => onUse('add')}>Keep both layouts</button>
        <button type="button" disabled={saving} onClick={close}>Not now</button>
      </div>
      <p className="react-display-note">Keep both if this screen rotates, like a tablet. You can remove a layout later in Studio.</p>
    </>
  } else {
    body = <>
      <h2 id="react-display-calibration-title">Check the edges</h2>
      <p>All four corner marks should be fully visible, with the grid filling the screen. Your pages then move onto this grid.</p>
      {wontFit}
      {state.kind === 'failed' && <p role="alert">{state.message}</p>}
      <div className="react-display-settings-actions">
        <button type="button" aria-pressed={matches || undefined} disabled={saving || !grid} onClick={() => onUse('switch')}>
          {saving ? 'Saving…' : 'Use this screen'}</button>
        <button type="button" disabled={saving} onClick={close}>{current ? 'Keep current size' : 'Not now'}</button>
      </div>
      <p className="react-display-note">Measured {size(screen)}{grid ? ` · grid ${grid.cols} × ${grid.rows}` : ''}
        {current ? ` · current ${size(current)}` : ' · no screen size yet'}</p>
    </>
  }

  return <dialog ref={dialog} className="react-display-calibration" aria-labelledby="react-display-calibration-title" onClose={onClose}
    style={cell ? { backgroundSize: `${cell.width}px ${cell.height}px` } : undefined}>
    {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map(corner => <span key={corner} aria-hidden className="react-display-corner" data-corner={corner} />)}
    <section>
      <p className="react-display-eyebrow">Calibrate screen</p>
      {body}
    </section>
  </dialog>
}

/** The layout's screen beside this one, drawn to scale. */
function ShapeChange({ from, to, grid }: { from: Screen; to: Screen; grid: GridProfile | null }) {
  const longest = Math.max(from.widthCssPx, from.heightCssPx, to.widthCssPx, to.heightCssPx)
  const box = (screen: Screen) => ({ width: Math.round(screen.widthCssPx / longest * 84), height: Math.round(screen.heightCssPx / longest * 84) })
  return <div className="react-display-shape-change" aria-hidden>
    <figure><span style={box(from)} /><figcaption>Pages now<br />{shapeOf(from)} · {size(from)}</figcaption></figure>
    <span className="react-display-shape-arrow">→</span>
    <figure data-new><span style={box(to)} /><figcaption>This screen<br />{shapeOf(to)} · {size(to)}{grid ? ` · ${grid.cols} × ${grid.rows}` : ''}</figcaption></figure>
  </div>
}
