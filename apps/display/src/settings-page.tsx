import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { GridProfile, V1DisplaySettings, V1RuntimeSettings } from '@haku/contracts'
import { pinMatches } from './pin.ts'
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle,
} from './ui/alert-dialog.tsx'
import { Button } from './ui/button.tsx'
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from './ui/select.tsx'
import { Slider } from './ui/slider.tsx'
import { Switch } from './ui/switch.tsx'
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group.tsx'
import './ui/display-ui.css'

// Settings is the last page (ADR-029): reached by swiping past the last page or from the edge bar. With a PIN set in
// Studio it opens behind a keypad, checked on the display so it works offline. Unpair needs a long press and a
// confirmation. Controls are coss UI, at their touch sizes.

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
  return <section className="react-display-settings-page font-sans text-foreground" aria-label="Display settings">
    {pin && !unlocked ? <PinPad verifier={pin} onUnlock={() => setUnlocked(true)} /> : <SettingsList {...props} />}
  </section>
}

const idleOptions = [
  { value: 60, label: 'After 1 minute' },
  { value: 300, label: 'After 5 minutes' },
  { value: 900, label: 'After 15 minutes' },
  { value: 0, label: 'Never' },
]

function SettingsList({ settings, runtime, save, saving, error, displayName, details, bounds, profile, orientations, banners, onBanners, onCalibrate, onUnpair }: SettingsPageProps) {
  const [confirming, setConfirming] = useState(false)
  const [unpairing, setUnpairing] = useState('')
  const idle = idleOptions.some(option => option.value === settings.idleReturnSeconds)
    ? idleOptions : [{ value: settings.idleReturnSeconds, label: `After ${settings.idleReturnSeconds} seconds` }, ...idleOptions]
  return <div className="mx-auto grid max-w-[1080px] gap-5">
    <header className="grid gap-1">
      <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">Display settings{saving ? ' · saving' : ''}</p>
      <h2 className="m-0 text-2xl font-normal">{displayName}</h2>
      <p className="m-0 font-mono text-xs text-muted-foreground">{details}</p>
    </header>
    <div className="columns-[340px] gap-4 *:mb-4 *:break-inside-avoid">
      <Group title="Look">
        <Row label="Appearance">
          <Choice label="Appearance" value={settings.appearance.mode} onChange={mode => save({ appearance: { ...settings.appearance, mode } })}
            options={[['light', 'Light'], ['dark', 'Dark'], ['automatic', 'Auto']] as [Mode, string][]} />
        </Row>
        <Row label="Low power"><Switch aria-label="Low power" checked={settings.lowPower} onCheckedChange={lowPower => save({ lowPower })} /></Row>
      </Group>
      <Group title="Screen">
        <Row label="Brightness" stacked>
          <Level label="Brightness" min={30} value={settings.brightness} onCommit={brightness => save({ brightness })} />
        </Row>
        <Row label="Night dimming"><Switch aria-label="Night dimming" checked={settings.nightDimming.enabled}
          onCheckedChange={enabled => save({ nightDimming: { ...settings.nightDimming, enabled } })} /></Row>
        {settings.nightDimming.enabled && <Row label="Night level" stacked>
          <Level label="Night level" min={10} value={settings.nightDimming.level}
            onCommit={level => save({ nightDimming: { ...settings.nightDimming, level } })} />
        </Row>}
        {runtime?.screenSaver && <Row label="Screen saver"><Switch aria-label="Screen saver" checked={settings.screenSaver.enabled}
          onCheckedChange={enabled => save({ screenSaver: { ...settings.screenSaver, enabled } })} /></Row>}
        {orientations && <Row label="Orientation">
          <Choice label="Orientation" value={settings.orientation} onChange={orientation => save({ orientation })}
            options={[['auto', 'Auto'], ['landscape', 'Landscape'], ['portrait', 'Portrait']] as [V1DisplaySettings['orientation'], string][]} />
        </Row>}
      </Group>
      <Group title="Behaviour">
        <Row label="Return to Home">
          <Select items={idle} value={settings.idleReturnSeconds}
            onValueChange={value => { if (value !== null) save({ idleReturnSeconds: value as V1DisplaySettings['idleReturnSeconds'] }) }}>
            <SelectTrigger aria-label="Return to Home" className="w-52 min-w-0"><SelectValue /></SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>{idle.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectPopup>
          </Select>
        </Row>
        <Row label="Smart rotate"><Switch aria-label="Smart rotate" checked={settings.smartRotate} onCheckedChange={smartRotate => save({ smartRotate })} /></Row>
        <Row label="Connection status"><Switch aria-label="Connection status" checked={banners} onCheckedChange={onBanners} /></Row>
        <Row label="Screen"><span className="font-mono text-xs text-muted-foreground">{bounds.width} × {bounds.height}{profile ? ` · ${profile.cols} × ${profile.rows}` : ''}</span></Row>
      </Group>
    </div>
    {error && <p className="m-0 text-sm text-destructive-foreground" role="alert">{error}</p>}
    <div className="flex max-w-[640px] flex-wrap gap-2 *:flex-1">
      {profile && <Button variant="outline" size="lg" onClick={onCalibrate}>Calibrate</Button>}
      <Button variant="outline" size="lg" onClick={() => location.reload()}>Reload</Button>
      <HoldButton label="Hold to unpair" onHold={() => setConfirming(true)} />
    </div>
    <p className="m-0 font-mono text-xs text-muted-foreground">Settings are saved on the server. Swipe right to go back to your pages.</p>
    <AlertDialog open={confirming} onOpenChange={open => { if (!open && unpairing !== 'busy') { setConfirming(false); setUnpairing('') } }}>
      <AlertDialogPopup bottomStickOnMobile={false} className="max-w-md font-sans text-foreground">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="font-normal">Unpair {displayName}?</AlertDialogTitle>
          <AlertDialogDescription>This browser forgets its pages and shows the pairing screen. Pair it again from Studio.</AlertDialogDescription>
          {unpairing && unpairing !== 'busy' && <p className="m-0 text-sm text-destructive-foreground" role="alert">{unpairing}</p>}
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-end rounded-b-[calc(var(--radius-2xl)-1px)]">
          <AlertDialogClose render={<Button variant="ghost" size="lg" disabled={unpairing === 'busy'} />}>Cancel</AlertDialogClose>
          <Button variant="destructive" size="lg" loading={unpairing === 'busy'} onClick={() => {
            setUnpairing('busy')
            onUnpair().catch(() => setUnpairing('Couldn’t unpair. Check the connection and try again.'))
          }}>Unpair</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  </div>
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="rounded-2xl border border-border bg-muted px-4 pt-3 pb-1">
    <h3 className="m-0 mb-1 font-mono text-xs font-normal tracking-widest text-muted-foreground uppercase">{title}</h3>
    {children}
  </section>
}

function Row({ label, stacked, children }: { label: string; stacked?: boolean; children: ReactNode }) {
  return <div className={stacked
    ? 'grid gap-3 border-b border-border py-3 last:border-b-0'
    : 'flex min-h-14 items-center justify-between gap-4 border-b border-border py-2 last:border-b-0'}>
    <span className="shrink-0">{label}</span>{children}
  </div>
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <ToggleGroup aria-label={label} variant="outline" size="lg" value={[value]}
    onValueChange={next => { const picked = next.at(-1) as T | undefined; if (picked && picked !== value) onChange(picked) }}>
    {options.map(([key, text]) => <ToggleGroupItem key={key} value={key}>{text}</ToggleGroupItem>)}
  </ToggleGroup>
}

/** A 5% step slider that saves when released, not on every step. */
function Level({ label, min, value, onCommit }: { label: string; min: number; value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  const first = (next: number | readonly number[]) => typeof next === 'number' ? next : next[0]!
  return <div className="flex items-center gap-4">
    <Slider getAriaLabel={() => label} min={min} max={100} step={5} value={shown} className="flex-1"
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const level = first(next); setDraft(null); if (level !== value) onCommit(level) }} />
    <span className="w-12 text-end font-mono text-sm tabular-nums">{shown}%</span>
  </div>
}

/** A destructive action needs a 1.5 second press, so a stray tap never starts it. */
function HoldButton({ label, onHold }: { label: string; onHold: () => void }) {
  const timer = useRef<number | undefined>(undefined)
  const [holding, setHolding] = useState(false)
  const stop = () => { window.clearTimeout(timer.current); setHolding(false) }
  useEffect(() => stop, [])
  return <Button variant="destructive-outline" size="lg" data-holding={holding || undefined}
    className="overflow-hidden after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:origin-left after:scale-x-0 after:bg-destructive data-holding:after:scale-x-100 data-holding:after:transition-transform data-holding:after:duration-[1500ms] data-holding:after:ease-linear"
    onPointerDown={event => {
      event.stopPropagation()
      setHolding(true)
      timer.current = window.setTimeout(() => { setHolding(false); onHold() }, 1500)
    }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onHold() } }}>{label}</Button>
}

function PinPad({ verifier, onUnlock }: { verifier: NonNullable<V1RuntimeSettings['pin']>; onUnlock: () => void }) {
  const [digits, setDigits] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'wrong'>('idle')
  const latest = useRef('')
  // The PIN can be 4 to 8 digits, so from the fourth digit on each entry is tried quietly; the right PIN opens
  // settings without OK. OK, or an eighth digit, says when a wrong PIN is wrong.
  async function check(value: string, quiet: boolean) {
    if (!quiet) setState('checking')
    const matches = await pinMatches(value, verifier)
    if (latest.current !== value) return
    if (matches) onUnlock()
    else if (!quiet) { setState('wrong'); setDigits(''); latest.current = '' }
  }
  function press(key: string) {
    if (state === 'checking') return
    if (key === 'delete') { setDigits(value => { latest.current = value.slice(0, -1); return latest.current }); return }
    if (key === 'enter') { if (digits.length >= 4) void check(digits, false); return }
    if (digits.length >= 8) return
    const next = digits + key
    latest.current = next
    setDigits(next)
    setState('idle')
    if (next.length >= 4) void check(next, next.length < 8)
  }
  return <div className="mx-auto grid w-[min(340px,100%)] justify-items-center gap-3 pt-[4vh] text-center">
    <p className="m-0 font-mono text-xs tracking-widest text-muted-foreground uppercase">Display settings</p>
    <h2 className="m-0 text-2xl font-normal">Enter the PIN</h2>
    <p className="m-0 my-1 flex min-h-3.5 gap-3" aria-live="polite" aria-label={`${digits.length} digits entered`}>
      {Array.from({ length: Math.max(4, digits.length) }, (_, index) => <span key={index}
        className={index < digits.length ? 'size-3.5 rounded-full border-[1.5px] border-primary bg-primary' : 'size-3.5 rounded-full border-[1.5px] border-muted-foreground'} />)}
    </p>
    <p className={state === 'wrong' ? 'm-0 text-sm text-destructive-foreground' : 'm-0 font-mono text-xs text-muted-foreground'} role={state === 'wrong' ? 'alert' : undefined}>
      {state === 'wrong' ? 'That PIN didn’t match. Try again.' : state === 'checking' ? 'Checking…' : 'The Owner sets this PIN in Studio.'}
    </p>
    <div className="grid w-full grid-cols-3 gap-2.5">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'enter'].map(key =>
        <Button key={key} variant={key === 'enter' ? 'default' : 'outline'} className="h-16 font-mono text-2xl font-normal"
          aria-label={key === 'delete' ? 'Delete' : key === 'enter' ? 'Open settings' : key}
          disabled={key === 'enter' && digits.length < 4} onClick={() => press(key)}>{key === 'delete' ? '⌫' : key === 'enter' ? 'OK' : key}</Button>)}
    </div>
  </div>
}
