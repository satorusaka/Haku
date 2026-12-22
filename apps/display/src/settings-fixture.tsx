import { useEffect, useState } from 'react'
import { defaultDisplaySettings, type DisplayZoom, type V1DisplaySettings, type V1RuntimeSettings } from '@haku/contracts'
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'
import { SettingsPage } from './settings-page.tsx'
import { usePaging } from './pager.tsx'
import { DisplayToolbar } from './toolbar.tsx'
import { useToolbar } from './toolbar-state.ts'

// /display/fixture?settings draws the Settings page (ADR-029, ADR-030) at the window's size with sample settings that
// save locally; &light uses the light appearance, &dialog opens the Unpair confirmation, &paged puts the page under the
// pager's swipe handlers and marks a page turn on <body data-paged>, &backdrop draws the display background and the
// Settings scrim behind it, as on a display, and &zoom=150 sets the display zoom (75, 100, 125, 150 or 200). &pin=1234 locks the page
// behind that PIN, with the toolbar over it.

export function SettingsFixture({ light, dialog, paged, backdrop, zoom, pin }: { light: boolean; dialog: boolean; paged?: boolean; backdrop?: boolean; zoom?: DisplayZoom; pin?: string }) {
  const paging = usePaging({ order: ['home', 'settings'], position: 1, live: true, reducedMotion: true,
    navigate: target => { document.body.dataset.paged = String(target) } })
  const [settings, setSettings] = useState<V1DisplaySettings>({
    ...defaultDisplaySettings,
    appearance: { ...defaultDisplaySettings.appearance, mode: 'automatic' },
    keyColor: '#54d8f4',
    background: { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 },
  })
  const [banners, setBanners] = useState(true)
  const [bounds, setBounds] = useState({ width: innerWidth, height: innerHeight })
  const appearance = light ? 'light' : 'dark'
  useEffect(() => {
    document.documentElement.dataset.hdUi = appearance
    document.documentElement.style.setProperty('--hd-ui-key', settings.keyColor)
  }, [appearance, settings.keyColor])
  useEffect(() => {
    const resize = () => setBounds({ width: innerWidth, height: innerHeight })
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    if (dialog) Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Unpair…')?.click()
  }, [dialog])
  const toolbar = useToolbar({ pinned: true, swipeEnabled: false })
  const [verifier, setVerifier] = useState<V1RuntimeSettings['pin']>(null)
  useEffect(() => { if (pin) void verifierFor(pin).then(setVerifier) }, [pin])
  const runtime = { schedule: { source: 'custom', timeZone: 'UTC', days: [] }, pin: verifier } as unknown as V1RuntimeSettings
  const { ref: _wheel, ...swipe } = paging.handlers
  if (pin && !verifier) return null
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance, keyColor: settings.keyColor }}>
    {backdrop && <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <DisplayBackground background={settings.background} screenCssPx={bounds} imageUrl={() => ''} />
      </div>
      <div className="react-display-settings-scrim" style={{ position: 'absolute', inset: 0 }} />
    </div>}
    <div style={{ position: 'relative' }} {...(paged ? swipe : {})}><SettingsPage settings={settings} runtime={runtime} save={change => setSettings(current => ({ ...current, ...change }))} saving={false} error=""
      displayName="Hallway clock" revision="c63ba2e" live active server="haku.local:8443" appearance={appearance} bounds={bounds}
      profile={{ cols: 14, rows: 6, widthCssPx: bounds.width, heightCssPx: bounds.height, paddingCssPx: 12, gapCssPx: 8, ...(zoom ? { zoom } : {}) }}
      banners={banners} onBanners={setBanners} onCalibrate={() => undefined} onUnpair={() => new Promise(() => undefined)} /></div>
    {pin && <DisplayToolbar toolbar={toolbar} live position={3} pages={['home', 'kitchen', 'media']} onSettings
      onMove={() => undefined} onHome={() => undefined} onOpenSettings={() => undefined} />}
  </DisplaySurface>
}

async function verifierFor(pin: string): Promise<NonNullable<V1RuntimeSettings['pin']>> {
  const salt = new Uint8Array(16)
  const iterations = 10_000
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const hash = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
  const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return { salt: encode(salt), hash: encode(hash), iterations, length: pin.length }
}
