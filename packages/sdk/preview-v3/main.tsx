// `cli.ts preview`: every layout of a v3 widget, drawn from its own preview (doc 30), in dark, light and tinted at 100%
// and 75%. A missing preview is listed with the sample the host generates instead. Edits reload as you save.
import { createRoot } from 'react-dom/client'
import { guidelineHints, isWidget, v3FootprintCorners, previewData, previewHints, standardRegistry, type V3Package, type V3Registry } from '@haku/contracts/v3'
import { WidgetPreview } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
// @ts-expect-error: provided by the preview server, the author's widget (source or built JSON).
import entry from 'virtual:haku-widget-v3'
// @ts-expect-error: provided by the preview server, the extension registry named with --registry.
import extension from 'virtual:haku-registry-v3'

const registry: V3Registry = { ...standardRegistry, ...extension }
const manifest = entry as V3Package
const looks = [
  { name: 'Dark', theme: 'dark', tinted: false, page: '#101113', ink: '#bfc0c6' },
  { name: 'Light', theme: 'light', tinted: false, page: '#e8e8eb', ink: '#4a4b50' },
  { name: 'Tinted', theme: 'dark', tinted: true, page: '#101113', ink: '#bfc0c6' },
] as const

function Preview() {
  if (!isWidget(manifest)) return <p style={{ color: '#ccc', font: '14px system-ui', padding: 24 }}>{manifest.title} is a complication. Complications have no layout of their own; preview them in a Full Page widget.</p>
  const hints = [...previewHints(manifest), ...guidelineHints(manifest)]
  return <div style={{ font: '12px system-ui' }}>
    <header style={{ padding: '20px 24px 8px', color: '#eee' }}>
      <h1 style={{ font: '600 16px system-ui', margin: 0 }}>{manifest.title} · {manifest.key} {manifest.release}</h1>
      <p style={{ color: '#9a9ba1' }}>Sample data from the widget's preview{manifest.preview?.zone ? ` · ${manifest.preview.at ?? '2026-12-12T10:09:30'} ${manifest.preview.zone}` : ''}. Controls are inert.</p>
      {hints.map((hint, i) => <p key={i} role="note" style={{ margin: '4px 0', color: '#e8a33d' }}>⚠ {hint.code} · {hint.path} · {hint.hint}</p>)}
    </header>
    {looks.map(look => <section key={look.name} style={{ background: look.page, color: look.ink, padding: '16px 24px 24px' }}>
      <h2 style={{ font: '600 13px system-ui', margin: '0 0 12px' }}>{look.name}</h2>
      {[100, 75].map(zoom => <div key={zoom} style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-end', marginBottom: 16 }}>
        {manifest.layouts.flatMap(({ footprint }) => v3FootprintCorners(footprint)).map(footprint => {
          const [columns = 1, rows = 1] = footprint.split('x').map(Number)
          const pitch = 80 * zoom / 100
          const width = columns * pitch - 8, height = rows * pitch - 8
          const generated = previewData(manifest, footprint, registry).generated
          return <figure key={footprint} style={{ margin: 0 }} data-footprint={footprint} data-zoom={zoom} data-look={look.name}>
            <div style={{ width, height }}>
              <WidgetPreview manifest={manifest} footprint={footprint} registry={registry}
                env={{ width, height, zoom, pitch, theme: look.theme, tinted: look.tinted, keyColor: '#28C697', locale: 'en-GB' }} />
            </div>
            <figcaption style={{ marginTop: 6 }}>{footprint.replace('x', ' × ')} · {zoom}%{generated.length ? ` · generated: ${generated.join(', ')}` : ''}</figcaption>
          </figure>
        })}
      </div>)}
    </section>)}
  </div>
}

createRoot(document.getElementById('app')!).render(<Preview />)
