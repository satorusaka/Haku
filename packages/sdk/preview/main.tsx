import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { v2CapabilityRegistry } from '@haku/contracts'
import { defaultDisplayStyle, referenceCellPitch, StyledSurface, WidgetV2, type DisplayStyle } from '@haku/renderer-react'
import '@haku/renderer-react/style.css'
// @ts-expect-error: provided by the preview server, the author's entry module.
import entry from 'virtual:haku-widget'
// @ts-expect-error: provided by the preview server, the capability files named with --capabilities.
import dependencyFiles from 'virtual:haku-capabilities'
import type { DefinedWidget } from '../src/index.ts'
import { previewCapabilities, previewState } from '../src/preview-data.ts'
import { measureTargets } from '../src/target-size.ts'

const widgets: DefinedWidget[] = 'package' in entry ? [entry] : Object.values(entry).filter(value => typeof value === 'object' && value !== null && 'package' in value) as DefinedWidget[]
const dependencies = v2CapabilityRegistry(dependencyFiles)
const styles: { name: string; style: Partial<DisplayStyle> }[] = [
  { name: 'Solid · Dark', style: {} },
  { name: 'Solid · Light', style: { appearance: 'light' } },
  { name: 'Glass · Dark', style: { surface: 'glass' } },
  { name: 'Tinted · Light', style: { rendering: 'tinted', appearance: 'light' } },
  { name: 'Low power', style: { surface: 'glass', lowPower: true } },
  { name: '200%', style: { cellPitch: referenceCellPitch * 2 } },
]
const wallpaper = 'radial-gradient(circle at 20% 30%, #ff8a5c, transparent 55%), radial-gradient(circle at 80% 70%, #4f7cff, transparent 50%), #1b1e36'

/** Measures the targets of the widget inside and lists target-size warnings under it (ADR-032); never blocks. */
function TargetCheck({ cell, scale, children }: { cell: number; scale: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  useLayoutEffect(() => {
    const article = ref.current?.querySelector('.hd2')
    const next = article ? measureTargets(article, cell, scale) : []
    if (next.join('\n') !== warnings.join('\n')) setWarnings(next)
  })
  return <div ref={ref}>
    {children}
    {warnings.map(warning => <p key={warning} role="note" style={{ margin: '4px 0 0', color: '#e8a33d' }}>⚠ {warning}</p>)}
  </div>
}

function Preview() {
  const [log, setLog] = useState('Use a control to see the command it would send.')
  const now = new Date()
  return <div style={{ padding: 16, color: '#aaa', font: '12px system-ui' }}>
    <p>{log}</p>
    {widgets.map(defined => {
      const { package: pkg, preview } = defined
      const capabilities = previewCapabilities(defined, dependencies)
      const state = previewState(defined, capabilities, now)
      return <section key={pkg.key}>
      <h2 style={{ color: '#eee', font: '600 14px system-ui' }}>{pkg.title} · {pkg.key} {pkg.release}</h2>
      {pkg.layouts.map(layout => {
        const [cols, rows] = layout.footprint === 'full' ? [10, 6] : layout.footprint.split('x').map(Number) as [number, number]
        const widget = { id: pkg.key, definitionId: pkg.key, settings: preview?.settings ?? {}, bindings: Object.fromEntries(Object.keys(pkg.inputs).map(key => [key, key])) }
        return <div key={layout.footprint} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          {styles.map(({ name, style: partial }) => {
            const style = { ...defaultDisplayStyle, ...partial }
            const size = (n: number) => style.cellPitch * n - style.cellPitch * 10 / referenceCellPitch
            return <figure key={name} style={{ margin: 0 }}>
              <figcaption>{layout.footprint} · {name}</figcaption>
              <StyledSurface style={style}>
                <div style={{ padding: 10, background: style.surface === 'glass' ? wallpaper : style.appearance === 'light' ? '#f9fafb' : '#0b0c0e' }}>
                  <TargetCheck cell={size(1)} scale={style.cellPitch / referenceCellPitch}><div style={{ width: size(cols), height: size(rows) }}>
                    <WidgetV2 widget={widget} manifest={pkg} cols={layout.footprint === 'full' ? 0 : cols} rows={layout.footprint === 'full' ? 0 : rows}
                      style={style} state={state} capabilities={capabilities} onIntent={intent => setLog(`${pkg.key}: ${intent.inputKey}.${intent.action} ${JSON.stringify(intent.args)}`)} />
                  </div></TargetCheck>
                </div>
              </StyledSurface>
            </figure>
          })}
        </div>
      })}
    </section>
    })}
  </div>
}

createRoot(document.getElementById('app')!).render(<Preview />)
