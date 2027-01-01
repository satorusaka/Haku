// `haku preview`: every layout of each widget, drawn from its own preview (doc 30), in dark, light and tinted at 100% and
// 75%. A missing preview is listed with the sample the host generates instead. The page follows the author's edits.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { guidelineHints, isWidget, widgetFootprintCorners, previewComplication, previewData, previewHints, standardRegistry, worstCaseComplication, type ComplicationManifest, type WidgetManifest, type WidgetRegistry } from '@haku/contracts/widgets'
import { HakuIcon, registerIcons, registerImages, type IconData } from '@haku/renderer-react'
import { WidgetPreview } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
import type { PreviewState } from '../src/cli/preview.ts'

const looks = [
  { name: 'Dark', theme: 'dark', tinted: false, page: '#101113', ink: '#bfc0c6' },
  { name: 'Light', theme: 'light', tinted: false, page: '#e8e8eb', ink: '#4a4b50' },
  { name: 'Tinted', theme: 'dark', tinted: true, page: '#101113', ink: '#bfc0c6' },
] as const

/** A complication as a page shows it, and every form a page may ask for. Its longest text is what pages make room for. */
function Complication({ manifest, registry }: { manifest: ComplicationManifest; registry: WidgetRegistry }) {
  const now = previewComplication(manifest, registry, { locale: 'en-GB', hourCycle: 'h23' })
  const forms = [['Text', now.text], ['Label', now.label], ['Short, while it has no data', now.short], ['Spoken', now.spoken], ['Longest text', worstCaseComplication(manifest, registry).text]] as const
  return <div style={{ font: '12px system-ui' }}>
    <header style={{ padding: '20px 24px 16px', color: '#eee' }}>
      <h1 style={{ font: '600 16px system-ui', margin: 0 }}>{manifest.title} · {manifest.key} {manifest.release}</h1>
      <p style={{ color: '#9a9ba1' }}>Sample data from the complication's preview.</p>
    </header>
    <div style={{ display: 'flex' }}>
      {looks.filter(look => !look.tinted).map(look => <section key={look.name} data-look={look.name} style={{ flex: 1, background: look.page, padding: '16px 24px 24px' }}>
        <h2 style={{ font: '600 13px system-ui', margin: '0 0 12px', color: look.ink }}>{look.name}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, font: '500 14px system-ui', color: look.ink }}>
          {now.icon && <HakuIcon name={now.icon} width={18} height={18} />}{now.label}
        </div>
        <div style={{ font: '600 24px system-ui', marginTop: 2, color: look.theme === 'dark' ? '#fff' : '#111' }}>{now.text}</div>
      </section>)}
    </div>
    <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '8px 24px', margin: 0, padding: 24, color: '#eee', fontSize: 13 }}>
      {forms.map(([name, value]) => value !== undefined && <div key={name} style={{ display: 'contents' }}>
        <dt style={{ color: '#9a9ba1' }}>{name}</dt><dd style={{ margin: 0 }}>{value}</dd></div>)}
    </dl>
  </div>
}

function Widget({ manifest, registry }: { manifest: WidgetManifest; registry: WidgetRegistry }) {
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
        {manifest.layouts.flatMap(({ footprint }) => widgetFootprintCorners(footprint)).map(footprint => {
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

function Preview() {
  const [state, setState] = useState<PreviewState>()
  const [chosen, setChosen] = useState(() => decodeURIComponent(location.hash.slice(1)))
  useEffect(() => {
    // The server sends the whole state on connect and after each edit.
    const updates = new EventSource('/updates')
    updates.onmessage = event => {
      const next = JSON.parse(event.data) as PreviewState
      if (next.icons) registerIcons(next.icons)
      if (next.images) registerImages(next.images)
      setState(next)
    }
    const follow = () => setChosen(decodeURIComponent(location.hash.slice(1)))
    addEventListener('hashchange', follow)
    return () => { updates.close(); removeEventListener('hashchange', follow) }
  }, [])
  if (!state) return null
  const widget = state.widgets.find(({ key }) => key === chosen) ?? state.widgets[0]
  const registry = { ...standardRegistry, ...state.capabilities }
  return <>
    {state.widgets.length > 1 && <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: '16px 24px 0', font: '13px system-ui' }}>
      {state.widgets.map(({ key, title }) => <a key={key} href={'#' + encodeURIComponent(key)} aria-current={key === widget?.key ? 'page' : undefined}
        style={{ color: key === widget?.key ? '#fff' : '#9a9ba1', textDecoration: 'none' }}>{title}</a>)}
    </nav>}
    {state.problems.map((problem, i) => <pre key={i} role="alert" style={{ margin: 0, padding: '12px 24px 0', color: '#ff8a80', font: '12px ui-monospace, monospace', whiteSpace: 'pre-wrap' }}>{problem}</pre>)}
    {widget ? isWidget(widget) ? <Widget key={widget.key} manifest={widget} registry={registry} /> : <Complication key={widget.key} manifest={widget} registry={registry} />
      : !state.problems.length && <p style={{ color: '#ccc', font: '14px system-ui', padding: 24 }}>This extension has no widgets or complications.</p>}
  </>
}

// Any Material Symbols name is valid in a widget, and a display gets the drawings it needs from its server. Here the
// whole set comes at once, and widgets redraw when it does (HAK-623).
fetch('/icons.json').then(response => response.json() as Promise<Record<string, IconData>>).then(registerIcons)
  .catch(error => console.error('The icons could not be loaded, so some are blank.', error))

createRoot(document.getElementById('app')!).render(<Preview />)
