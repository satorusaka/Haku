import { useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { RequestError } from '@haku/browser'
import { displayV1 } from '@haku/browser/v1'
import { defaultDisplaySettings, formatDisplayRequestCode, type V1DisplaySettings } from '@haku/contracts'
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'

// The pairing screen (HAK-406, doc 01 in P-HAK-13): a browser at /display that isn't a display yet asks to be added,
// shows a short code and a QR code, and checks in until the Owner approves it in Studio. Then it collects its pairing.

/** Where the screen keeps its request's secret, so a reload shows the same code instead of starting over. */
export const requestSecretKey = 'haku-display-request'
const deniedRestartMs = 60_000

export type PairingView =
  | { kind: 'asking' }
  | { kind: 'waiting'; code: string; codeExpiresAt: number }
  | { kind: 'approved'; displayName: string }
  | { kind: 'denied' }
  | { kind: 'busy' }
  | { kind: 'unreachable' }

type Session = Awaited<ReturnType<typeof displayV1.claim>>

function screenReport() {
  return {
    widthCssPx: Math.min(10000, Math.max(160, Math.round(window.innerWidth))),
    heightCssPx: Math.min(10000, Math.max(160, Math.round(window.innerHeight))),
    devicePixelRatio: Math.min(8, Math.max(0.5, window.devicePixelRatio || 1)),
  }
}

function readSecret() {
  try { return localStorage.getItem(requestSecretKey) } catch { return null }
}
function writeSecret(secret: string | null) {
  try { if (secret) localStorage.setItem(requestSecretKey, secret); else localStorage.removeItem(requestSecretKey) } catch { /* Private mode: a reload starts over. */ }
}

/** Runs the request: ask, check in, claim. onPaired gets the new session once this browser holds its pairing. */
function usePairingRequest(onPaired: (session: Session) => void) {
  const [view, setView] = useState<PairingView>({ kind: 'asking' })
  const [restart, setRestart] = useState(0)
  const latest = useRef(onPaired)
  latest.current = onPaired
  useEffect(() => {
    const stop = new AbortController()
    let timer = 0
    let interval = 3000
    const later = (run: () => void, ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(run, ms) }

    async function ask() {
      try {
        const created = await displayV1.requestPairing(screenReport(), stop.signal)
        writeSecret(created.secret)
        interval = created.checkInSeconds * 1000
        setView({ kind: 'waiting', code: created.code, codeExpiresAt: Date.parse(created.codeExpiresAt) })
        later(() => void checkIn(created.secret), interval)
      } catch (error) {
        if (stop.signal.aborted) return
        // Too many screens are waiting, or this address asked too often: try again in a minute.
        if (error instanceof RequestError && error.status === 429) { setView({ kind: 'busy' }); later(() => void ask(), 60_000); return }
        setView({ kind: 'unreachable' })
        later(() => void ask(), 5000)
      }
    }

    async function checkIn(secret: string) {
      try {
        const state = await displayV1.checkIn(secret, AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]))
        if (state.state === 'waiting') {
          setView({ kind: 'waiting', code: state.code, codeExpiresAt: Date.parse(state.codeExpiresAt) })
          later(() => void checkIn(secret), interval)
        } else if (state.state === 'denied') {
          writeSecret(null)
          setView({ kind: 'denied' })
          later(() => void ask(), deniedRestartMs)
        } else {
          setView({ kind: 'approved', displayName: state.displayName })
          const session = await displayV1.claim(secret, stop.signal)
          writeSecret(null)
          if (!stop.signal.aborted) latest.current(session)
        }
      } catch (error) {
        if (stop.signal.aborted) return
        // The request ended (the screen was away, or an approval lapsed): start a new one with a new code.
        if (error instanceof RequestError && (error.status === 410 || error.status === 409)) { writeSecret(null); void ask(); return }
        setView(current => current.kind === 'waiting' ? current : { kind: 'unreachable' })
        later(() => void checkIn(secret), 5000)
      }
    }

    const saved = readSecret()
    if (saved) void checkIn(saved)
    else void ask()
    return () => { stop.abort(); window.clearTimeout(timer) }
  }, [restart])
  return { view, startOver: () => { writeSecret(null); setView({ kind: 'asking' }); setRestart(value => value + 1) } }
}

export function Qr({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 })
    let path = ''
    qr.data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z` }))
    return { size: qr.size, path }
  }, [value])
  return <svg className="pairing-qr-code" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label="QR code that opens Studio">
    <path d={path} fill="#0b0c0e" />
  </svg>
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

function useBounds() {
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight })
  useEffect(() => {
    const resize = () => setBounds({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return bounds
}

const notes = {
  ended: 'This screen was unpaired in Studio.',
  retired: 'Its display was retired in Studio, and its saved pages were cleared.',
} as const

/** The screen itself, drawn from a view so the fixture can show each state without a server. */
export function PairingLayout({ view, appearance, host, reason, now, onStartOver }: {
  view: PairingView; appearance: 'light' | 'dark'; host: string; reason?: keyof typeof notes; now: number; onStartOver?: () => void
}) {
  const bounds = useBounds()
  const portrait = bounds.height > bounds.width
  useEffect(() => { document.documentElement.dataset.hdUi = appearance }, [appearance])
  const background = { ...defaultDisplaySettings.background, type: 'shader', preset: 'meshGradient', colors: null, speed: 1 } as V1DisplaySettings['background']
  const left = view.kind === 'waiting' ? Math.max(0, Math.ceil((view.codeExpiresAt - now) / 1000)) : 0
  const meta = `${bounds.width} × ${bounds.height} · ${portrait ? 'Portrait' : 'Landscape'} · ${host}`
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance }}>
    <div className="pairing-backdrop" aria-hidden>
      <div className="pairing-backdrop-fill">
        <DisplayBackground background={background} sizeCssPx={Math.max(bounds.width, bounds.height)} imageUrl={() => ''} />
      </div>
      <div className="react-display-settings-scrim pairing-backdrop-fill" />
    </div>
    <main className="pairing" data-portrait={portrait || undefined}>
      {view.kind === 'approved' ? <section className="pairing-copy">
        <p className="react-display-eyebrow">Haku display</p>
        <h1>Added as {view.displayName}</h1>
        <p className="pairing-lede">Approved in Studio. Getting its pages ready…</p>
        <div className="react-display-progress" role="progressbar" aria-label="Getting pages ready" />
      </section> : view.kind === 'denied' ? <section className="pairing-copy">
        <p className="react-display-eyebrow">Haku display</p>
        <h1>Not added</h1>
        <p className="pairing-lede">This screen was turned away in Studio. It shows a new code in a minute.</p>
        <button type="button" className="pairing-button" onClick={onStartOver}>Show a new code</button>
      </section> : view.kind === 'waiting' ? <>
        <section className="pairing-copy">
          <p className="react-display-eyebrow">Haku display · Not added yet</p>
          <h1>Add this screen in Studio</h1>
          <p className="pairing-lede">Open the bell in Studio, or go to Displays › Add display, and enter this code.</p>
          <div className="pairing-code" role="text" aria-label={`Code ${view.code.split('').join(' ')}`}>
            {formatDisplayRequestCode(view.code).split('·').map((part, index) => <span key={index}>{part}</span>)}
          </div>
          <p className="react-display-note pairing-meta">
            New code in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · {meta}
          </p>
          {reason && <p className="react-display-note pairing-meta">{notes[reason]}</p>}
        </section>
        <aside className="pairing-qr">
          <Qr value={`${location.origin}/studio/displays/add?code=${view.code}`} />
          <p>Or scan with your phone to open Studio with the code filled in.</p>
        </aside>
      </> : <section className="pairing-copy">
        <p className="react-display-eyebrow">Haku display · Not added yet</p>
        <h1>{view.kind === 'busy' ? 'Too many screens are waiting' : view.kind === 'unreachable' ? 'Can’t reach Haku' : 'Getting a code'}</h1>
        <p className="pairing-lede">{view.kind === 'busy' ? 'Add or turn away the screens waiting in Studio. This one tries again in a minute.'
          : view.kind === 'unreachable' ? 'Check this screen’s network. It keeps trying.' : 'One moment.'}</p>
        <p className="react-display-note pairing-meta">{meta}</p>
      </section>}
    </main>
  </DisplaySurface>
}

/** The live pairing screen. */
export function PairingScreen({ reason, onPaired }: { reason?: 'ended' | 'retired'; onPaired: (session: Session) => void }) {
  const { view, startOver } = usePairingRequest(onPaired)
  const now = useNow(view.kind === 'waiting')
  const appearance = useMemo(() => matchMedia('(prefers-color-scheme: light)').matches ? 'light' as const : 'dark' as const, [])
  return <PairingLayout view={view} appearance={appearance} host={location.host} reason={reason} now={now} onStartOver={startOver} />
}
