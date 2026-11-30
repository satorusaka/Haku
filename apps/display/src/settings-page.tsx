import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { GridProfile, V1DisplaySettings, V1RuntimeSettings } from '@haku/contracts'
import { pinMatches } from './pin.ts'

// Settings is the last page (ADR-029): reached by swiping past the last page or from the edge bar. With a PIN set in
// Studio it opens behind a keypad, checked on the display so it works offline. Unpair needs a long press and a
// confirmation.

type Mode = V1DisplaySettings['appearance']['mode']
export type SettingsPageProps = {
  settings: V1DisplaySettings
  runtime: V1RuntimeSettings | undefined
  save: (change: Partial<V1DisplaySettings>) => void
  saving: boolean
  error: string
  displayName: string
  details: string
  bounds: { width: number; height: number }
  profile: GridProfile | undefined
  orientations: boolean
  banners: boolean
  onBanners: (value: boolean) => void
  onCalibrate: () => void
  onUnpair: () => Promise<void>
}

export function SettingsPage(props: SettingsPageProps) {
  const [unlocked, setUnlocked] = useState(false)
  const pin = props.runtime?.pin
  return <section className="react-display-settings-page" aria-label="Display settings">
    {pin && !unlocked ? <PinPad verifier={pin} onUnlock={() => setUnlocked(true)} /> : <SettingsList {...props} />}
  </section>
}

function SettingsList({ settings, runtime, save, saving, error, displayName, details, bounds, profile, orientations, banners, onBanners, onCalibrate, onUnpair }: SettingsPageProps) {
  const [confirming, setConfirming] = useState(false)
  const [unpairing, setUnpairing] = useState('')
  return <div className="react-display-settings-body">
    <header>
      <p className="react-display-eyebrow">Display settings{saving ? ' · saving' : ''}</p>
      <h2>{displayName}</h2>
      <p className="react-display-note">{details}</p>
    </header>
    <div className="react-display-settings-columns">
      <Group title="Look">
        <Row label="Appearance">
          <Segmented value={settings.appearance.mode} onChange={mode => save({ appearance: { ...settings.appearance, mode } })}
            options={[['light', 'Light'], ['dark', 'Dark'], ['automatic', 'Auto']] as [Mode, string][]} />
        </Row>
        <Row label="Low power"><Switch checked={settings.lowPower} onChange={lowPower => save({ lowPower })} /></Row>
      </Group>
      <Group title="Screen">
        <Row label="Brightness">
          <input type="range" min={30} max={100} step={5} value={settings.brightness} aria-label="Brightness" aria-valuetext={`${settings.brightness}%`}
            onChange={event => save({ brightness: Number(event.target.value) })} />
        </Row>
        <Row label="Night dimming"><Switch checked={settings.nightDimming.enabled}
          onChange={enabled => save({ nightDimming: { ...settings.nightDimming, enabled } })} /></Row>
        {settings.nightDimming.enabled && <Row label="Night level">
          <input type="range" min={10} max={100} step={5} value={settings.nightDimming.level} aria-label="Night level" aria-valuetext={`${settings.nightDimming.level}%`}
            onChange={event => save({ nightDimming: { ...settings.nightDimming, level: Number(event.target.value) } })} />
        </Row>}
        {runtime?.screenSaver && <Row label="Screen saver"><Switch checked={settings.screenSaver.enabled}
          onChange={enabled => save({ screenSaver: { ...settings.screenSaver, enabled } })} /></Row>}
        {orientations && <Row label="Orientation">
          <Segmented value={settings.orientation} onChange={orientation => save({ orientation })}
            options={[['auto', 'Auto'], ['landscape', 'Landscape'], ['portrait', 'Portrait']] as [V1DisplaySettings['orientation'], string][]} />
        </Row>}
      </Group>
      <Group title="Behaviour">
        <Row label="Return to Home">
          <select value={settings.idleReturnSeconds} aria-label="Return to Home"
            onChange={event => save({ idleReturnSeconds: Number(event.target.value) as V1DisplaySettings['idleReturnSeconds'] })}>
            {[0, 60, 300].includes(settings.idleReturnSeconds) ? null : <option value={settings.idleReturnSeconds}>After {settings.idleReturnSeconds} seconds</option>}
            <option value={60}>After 1 minute</option>
            <option value={300}>After 5 minutes</option>
            <option value={0}>Never</option>
          </select>
        </Row>
        <Row label="Connection status"><Switch checked={banners} onChange={onBanners} /></Row>
        <Row label="Screen"><span className="react-display-note">{bounds.width} × {bounds.height}{profile ? ` · ${profile.cols} × ${profile.rows}` : ''}</span></Row>
      </Group>
    </div>
    {error && <p className="react-display-note" role="alert">{error}</p>}
    <div className="react-display-settings-actions">
      {profile && <button type="button" onClick={onCalibrate}>Calibrate</button>}
      <button type="button" onClick={() => location.reload()}>Reload</button>
      <HoldButton label="Hold to unpair" onHold={() => setConfirming(true)} />
    </div>
    <p className="react-display-note">Settings are saved on the server. Swipe right to go back to your pages.</p>
    {confirming && <Confirm title={`Unpair ${displayName}?`}
      body="This browser forgets its pages and shows the pairing screen. Pair it again from Studio."
      action={unpairing === 'busy' ? 'Unpairing…' : 'Unpair'} error={unpairing && unpairing !== 'busy' ? unpairing : ''}
      onCancel={() => { setConfirming(false); setUnpairing('') }}
      onConfirm={() => {
        setUnpairing('busy')
        onUnpair().catch(() => setUnpairing('Couldn’t unpair. Check the connection and try again.'))
      }} />}
  </div>
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="react-display-settings-group"><legend>{title}</legend>{children}</fieldset>
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="react-display-setting"><span>{label}</span>{children}</div>
}
function Switch({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} className="react-display-switch" onClick={() => onChange(!checked)}><span /></button>
}
function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <div className="react-display-segmented" role="radiogroup">
    {options.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}>{label}</button>)}
  </div>
}

/** A destructive action needs a 1.5 second press, so a stray tap never starts it. */
function HoldButton({ label, onHold }: { label: string; onHold: () => void }) {
  const timer = useRef<number | undefined>(undefined)
  const [holding, setHolding] = useState(false)
  const stop = () => { window.clearTimeout(timer.current); setHolding(false) }
  useEffect(() => stop, [])
  return <button type="button" className="react-display-hold" data-holding={holding || undefined}
    onPointerDown={event => {
      event.stopPropagation()
      setHolding(true)
      timer.current = window.setTimeout(() => { setHolding(false); onHold() }, 1500)
    }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onHold() } }}>{label}</button>
}

function Confirm({ title, body, action, error, onCancel, onConfirm }: {
  title: string; body: string; action: string; error: string; onCancel: () => void; onConfirm: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="react-display-confirm" aria-labelledby="react-display-confirm-title" onClose={onCancel}>
    <h2 id="react-display-confirm-title">{title}</h2>
    <p>{body}</p>
    {error && <p role="alert">{error}</p>}
    <div className="react-display-settings-actions">
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="button" data-tone="danger" disabled={action !== 'Unpair'} onClick={onConfirm}>{action}</button>
    </div>
  </dialog>
}

function PinPad({ verifier, onUnlock }: { verifier: NonNullable<V1RuntimeSettings['pin']>; onUnlock: () => void }) {
  const [digits, setDigits] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'wrong'>('idle')
  async function check(value: string) {
    setState('checking')
    if (await pinMatches(value, verifier)) onUnlock()
    else { setState('wrong'); setDigits('') }
  }
  function press(key: string) {
    if (state === 'checking') return
    if (key === 'delete') { setDigits(value => value.slice(0, -1)); return }
    if (key === 'enter') { if (digits.length >= 4) void check(digits); return }
    const next = (digits + key).slice(0, 8)
    setDigits(next)
    setState('idle')
  }
  return <div className="react-display-pin">
    <p className="react-display-eyebrow">Display settings</p>
    <h2>Enter the PIN</h2>
    <p className="react-display-pin-dots" aria-live="polite" aria-label={`${digits.length} digits entered`}>
      {Array.from({ length: Math.max(4, digits.length) }, (_, index) => <span key={index} data-filled={index < digits.length || undefined} />)}
    </p>
    <p className="react-display-note" role={state === 'wrong' ? 'alert' : undefined}>
      {state === 'wrong' ? 'That PIN didn’t match. Try again.' : state === 'checking' ? 'Checking…' : 'The Owner sets this PIN in Studio.'}
    </p>
    <div className="react-display-keypad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'enter'].map(key =>
        <button key={key} type="button" aria-label={key === 'delete' ? 'Delete' : key === 'enter' ? 'Open settings' : key}
          disabled={key === 'enter' && digits.length < 4} onClick={() => press(key)}>{key === 'delete' ? '⌫' : key === 'enter' ? 'OK' : key}</button>)}
    </div>
  </div>
}
