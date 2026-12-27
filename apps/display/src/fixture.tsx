import { createRoot } from 'react-dom/client'
import type { DisplayZoom } from '@haku/contracts'
import '@haku/renderer-react/style.css'
import './react-runtime.css'
import { BackgroundsFixture } from './backgrounds-fixture.tsx'
import { ShaderThumbs } from './shader-thumbs.tsx'
import { SettingsFixture } from './settings-fixture.tsx'
import { CoversFixture } from './covers-fixture.tsx'
import { ToolbarFixture } from './toolbar-fixture.tsx'
import { CalibrationFixture } from './calibration-fixture.tsx'
import { PairingLayout, type PairingView } from './pairing-screen.tsx'

// Widgets are reviewed in the widget lab (`npm run dev -- --mode lab`); this page keeps the display's own pieces.
// /display/fixture?pairing draws the pairing screen (HAK-406); add &light, or &approved, &denied, &busy, &unreachable,
// &ended or &retired.
// /display/fixture?calibration draws the calibrate dialog for a new screen shape (calibration-fixture.tsx).
// /display/fixture?toolbar draws the toolbar over a page of tiles (toolbar-fixture.tsx).
// /display/fixture?covers draws the cover gestures (covers-fixture.tsx).
// /display/fixture?settings draws the Settings page at the window's size; add &light, or &dialog for Unpair, &zoom=150,
// &pin=1234 for the PIN page.
// /display/fixture?shaderThumbs draws the background presets Studio's picker shows; add &light.
// /display/fixture?backgrounds shows every background kind (HAK-127); add &light, &glass or &lowPower.
const params = new URLSearchParams(location.search)
const fixedNow = Date.parse('2026-12-18T10:00:00Z')
const pairingView: PairingView = params.has('approved') ? { kind: 'approved', displayName: 'Living room' }
  : params.has('denied') ? { kind: 'denied' } : params.has('busy') ? { kind: 'busy' } : params.has('unreachable') ? { kind: 'unreachable' }
    : { kind: 'waiting', code: 'K7Q4MX', codeExpiresAt: fixedNow + 521_000 }
// &zoom=150 draws the chrome at a display zoom, as the display's <main> sets it (HAK-433).
if (params.has('zoom')) document.documentElement.style.setProperty('--hd-zoom', String(Number(params.get('zoom')) / 100))
createRoot(document.getElementById('app')!).render(params.has('calibration')
  ? <CalibrationFixture light={params.has('light')} view={params.has('switched') ? 'switched' : params.has('added') ? 'added' : params.has('same') ? 'same' : 'switch'} />
  : params.has('toolbar') ? <ToolbarFixture light={params.has('light')} />
  : params.has('pairing')
  ? <PairingLayout view={pairingView} appearance={params.has('light') ? 'light' : 'dark'} host="haku.home" now={fixedNow}
    reason={params.has('ended') ? 'ended' : params.has('retired') ? 'retired' : undefined} />
  : params.has('covers')
  ? <CoversFixture light={params.has('light')} resting={params.has('resting')} critical={params.has('critical')} notice={params.has('notice')} motion={params.has('reduced') ? 'reduced' : 'full'} />
  : params.has('shaderThumbs') ? <ShaderThumbs appearance={params.has('light') ? 'light' : 'dark'} />
  : params.has('backgrounds')
  ? <BackgroundsFixture appearance={params.has('light') ? 'light' : 'dark'} surface={params.has('glass') ? 'glass' : 'solid'} lowPower={params.has('lowPower')} />
  : <SettingsFixture light={params.has('light')} dialog={params.has('dialog')} paged={params.has('paged')} backdrop={params.has('backdrop')} pin={params.get('pin') ?? undefined} zoom={params.has('zoom') ? Number(params.get('zoom')) as DisplayZoom : undefined} />)
