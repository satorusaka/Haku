import { useEffect, useMemo, useState } from 'react'
import { encode } from 'uqr'
import { defaultDisplaySettings } from '@haku/contracts'
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'

// Mock: the device-first pairing screen every new browser shows at /display (not wired to the server).
// /display/fixture?pairing; add &light, &approved, &expiring.
function Qr({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 })
    let path = ''
    qr.data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z` }))
    return { size: qr.size, path }
  }, [value])
  return <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ display: 'block', width: '100%', height: 'auto', background: '#fff', borderRadius: 12 }}>
    <path d={path} fill="#0b0c0e" />
  </svg>
}

export function PairingFixture({ light, approved, expiring }: { light: boolean; approved: boolean; expiring: boolean }) {
  const appearance = light ? 'light' : 'dark'
  const [bounds, setBounds] = useState({ width: innerWidth, height: innerHeight })
  const keyColor = '#54d8f4'
  useEffect(() => {
    document.documentElement.dataset.hdUi = appearance
    const resize = () => setBounds({ width: innerWidth, height: innerHeight })
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [appearance])
  const portrait = bounds.height > bounds.width
  const code = ['K7Q', '4MX']
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance, keyColor }}>
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <DisplayBackground background={{ ...defaultDisplaySettings.background, type: 'shader', preset: 'meshGradient', colors: null, speed: 1 } as never}
          sizeCssPx={Math.max(bounds.width, bounds.height)} imageUrl={() => ''} />
      </div>
      <div className="react-display-settings-scrim" style={{ position: 'absolute', inset: 0 }} />
    </div>
    <main className="pairing" data-portrait={portrait || undefined}>
      {approved ? <section className="pairing-copy">
        <p className="react-display-eyebrow">Haku display</p>
        <h1>Added as Living room</h1>
        <p className="pairing-lede">Approved in Studio. Saving its pages for offline use…</p>
        <div className="react-display-progress" role="progressbar" aria-label="Saving pages" />
      </section> : <>
        <section className="pairing-copy">
          <p className="react-display-eyebrow">Haku display · Not added yet</p>
          <h1>Add this screen in Studio</h1>
          <p className="pairing-lede">Open the bell in Studio, or go to Displays › Add display, and enter this code.</p>
          <div className="pairing-code" aria-label={`Code ${code.join(' ')}`}>
            {code.map((part, index) => <span key={index}>{part}</span>)}
          </div>
          <p className="react-display-note pairing-meta">
            {expiring ? 'New code in 0:24' : 'New code in 8:41'} · {bounds.width} × {bounds.height} · {portrait ? 'Portrait' : 'Landscape'} · haku.home
          </p>
        </section>
        <aside className="pairing-qr">
          <Qr value="https://haku.home/studio/displays/add?code=K7Q4MX" />
          <p>Or scan with your phone to open Studio with the code filled in.</p>
        </aside>
      </>}
    </main>
  </DisplaySurface>
}
