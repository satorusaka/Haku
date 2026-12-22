import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { v1ShaderPresets, type GridProfile, type V1Background, type V1DisplaySettings, type V1RuntimeSettings } from '@haku/contracts'
import { v3EventKindNames, v3EventKinds, type V3Reaction } from '@haku/contracts/v3'
import { clockTime, householdFormats, keyRamp, shaderFallback } from '@haku/renderer-react'
import {
  ColorPickerIcon, ComputerIcon, ContrastIcon, FullScreenIcon, Home01Icon, Image02Icon, InformationCircleIcon, Layers01Icon, Leaf01Icon,
  LockPasswordIcon, Moon02Icon, PaintBoardIcon, PaintBrush01Icon, RefreshIcon, ServerStack01Icon, Shield01Icon,
  SlidersHorizontalIcon, SparklesIcon, SquareRoundCornerIcon, Sun03Icon, Tablet01Icon, Tag01Icon, Unlink03Icon, Wifi01Icon,
} from '@hugeicons/core-free-icons'
import { pinMatches } from './pin.ts'
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle,
} from './ui/alert-dialog.tsx'
import { Button } from './ui/button.tsx'
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from './ui/select.tsx'
import { Slider } from './ui/slider.tsx'
import { Switch } from './ui/switch.tsx'
import { RadioGroup, RadioPrimitive } from './ui/radio-group.tsx'
import { SegmentedControl, SegmentedControlItem } from './ui/segmented-control.tsx'
import { ShellIcon, type ShellGlyph } from './ui/icons.tsx'
import { cn } from './ui/utils.ts'
import './ui/display-ui.css'

// Settings is the last page (ADR-029): reached by swiping past the last page or from the edge bar. With a PIN set in
// Studio it opens behind a keypad, checked on the display so it works offline. The sections and their order match
// Studio's settings sheet (ADR-030): one card each, in one column, with a section list beside it on wide screens.
// Unpair asks for confirmation. Controls are coss UI, at their touch sizes, with Hugeicons (ADR-037).

type Mode = V1DisplaySettings['appearance']['mode']
export type SettingsPageProps = {
  settings: V1DisplaySettings
  runtime: V1RuntimeSettings | undefined
  save: (change: Partial<V1DisplaySettings>) => void
  saving: boolean
  error: string
  displayName: string
  /** The published revision, shortened; null before the first one. */
  revision: string | null
  /** Connected to the server and showing fresh state. */
  live: boolean
  server: string
  /** The appearance on screen now, for the shader pictures. */
  appearance: 'light' | 'dark'
  bounds: { width: number; height: number }
  profile: GridProfile | undefined
  banners: boolean
  onBanners: (value: boolean) => void
  onCalibrate: () => void
  onUnpair: () => Promise<void>
}

export function SettingsPage(props: SettingsPageProps) {
  const [unlocked, setUnlocked] = useState(false)
  const pin = props.runtime?.pin
  // The page follows the display zoom like the grid does (ADR-028): its contents are drawn at zoom / 100 and lay out
  // for the width that leaves, so 150% on a 1280-wide screen gets the 853-wide layout, without the section list.
  const zoom = (props.profile?.zoom ?? 100) / 100
  const width = props.bounds.width / zoom
  return <section className="react-display-settings-page font-sans text-foreground" aria-label="Display settings"
    data-settings-width={width < 480 ? 'narrow' : width >= 960 ? 'wide' : 'regular'} style={{ '--settings-zoom': zoom } as CSSProperties}>
    <div className="react-display-settings-zoom">
      <SettingsZoom value={zoom}>{pin && !unlocked ? <PinPad verifier={pin} onUnlock={() => setUnlocked(true)} /> : <SettingsList {...props} />}</SettingsZoom>
    </div>
  </section>
}

/** The display zoom as a factor, for the select menus and dialogs, which open outside the page. */
const SettingsZoom = createContext(1)

const idleOptions = [
  { value: 60, label: 'After 1 minute' },
  { value: 300, label: 'After 5 minutes' },
  { value: 900, label: 'After 15 minutes' },
  { value: 0, label: 'Never' },
]

const sections = [
  { id: 'appearance', title: 'Appearance', icon: PaintBrush01Icon },
  { id: 'background', title: 'Background', icon: Image02Icon },
  { id: 'screen', title: 'Screen', icon: Tablet01Icon },
  { id: 'behaviour', title: 'Behaviour', icon: SlidersHorizontalIcon },
  { id: 'security', title: 'Security', icon: Shield01Icon },
  { id: 'about', title: 'About', icon: InformationCircleIcon },
] as const
type SectionId = typeof sections[number]['id']

/** Key colour presets (Haku Flows, Display theme), the same as Studio's. */
const keyColors = [
  { name: 'Signal', hex: '#ff2019' }, { name: 'Amber', hex: '#ffb330' }, { name: 'Phosphor', hex: '#59de65' },
  { name: 'Cyan', hex: '#54d8f4' }, { name: 'Violet', hex: '#9874ff' },
] as const
/** Background colour presets, the same as Studio's. */
const solidColors = ['#0b0c0e', '#101216', '#1b2230', '#183a2a', '#3a1d2b', '#f4f4f2'] as const
type ShaderPreset = typeof v1ShaderPresets[number]
const shaderLabels: Record<ShaderPreset, string> = { meshGradient: 'Mesh gradient', grainGradient: 'Grain gradient', warp: 'Warp', dotOrbit: 'Dot orbit' }
// Still frames of each preset in the default key colours (the same pictures Studio's picker shows).
const shaderPictures = Object.fromEntries(Object.entries(import.meta.glob<string>('./shaders/*.webp', { eager: true, import: 'default' }))
  .map(([path, url]) => [path.slice('./shaders/'.length, -'.webp'.length), url]))

function SettingsList({ settings, runtime, save, saving, error, displayName, revision, live, server, appearance: shown, bounds, profile, banners, onBanners, onCalibrate, onUnpair }: SettingsPageProps) {
  const zoom = useContext(SettingsZoom)
  const [confirming, setConfirming] = useState(false)
  const [unpairing, setUnpairing] = useState('')
  const current = useCurrentSection()
  const idle = idleOptions.some(option => option.value === settings.idleReturnSeconds)
    ? idleOptions : [{ value: settings.idleReturnSeconds, label: `After ${settings.idleReturnSeconds} seconds` }, ...idleOptions]
  const appearance = settings.appearance
  const formats = householdFormats(runtime?.household)
  const schedule = runtime?.schedule.source === 'location' ? 'Sunrise and sunset'
    : `Light ${clockTime(appearance.lightAt, formats)} · Dark ${clockTime(appearance.darkAt, formats)}`

  return <div className="mx-auto flex max-w-[866px] justify-center gap-9">
    <nav aria-label="Settings sections" className="sticky top-0 hidden w-[190px] shrink-0 gap-0.5 self-start pt-[100px] wide:grid">
      {sections.map(section => <button key={section.id} type="button" data-slot="section-link" aria-current={current === section.id ? 'true' : undefined}
        className="flex h-11 items-center gap-3 rounded-lg px-3.5 text-start text-muted-foreground aria-[current]:bg-accent aria-[current]:text-foreground"
        onClick={() => document.getElementById(`settings-${section.id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}>
        <ShellIcon icon={section.icon} size={22} className="shrink-0" />{section.title}
      </button>)}
    </nav>
    <div className="grid w-full max-w-[640px] min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-7">
      <header className="grid gap-1">
        <h2 className="m-0 text-[28px] leading-tight font-normal">Settings</h2>
        <p className="m-0 flex items-center gap-2 text-muted-foreground">
          {displayName} ·<span aria-hidden className={cn('size-2 rounded-full', live ? 'bg-[#79d157]' : 'bg-muted-foreground')} />
          {saving ? 'Saving…' : live ? 'Live' : 'Offline'}
        </p>
        <p role="status" aria-live="polite" className="sr-only">{saving ? 'Saving…' : ''}</p>
      </header>
      {error && <p className="m-0 text-sm text-destructive-foreground" role="alert">{error}</p>}

      <Section id="appearance">
        <Row icon={ContrastIcon} label="Theme" wraps>
          <Choice label="Theme" value={appearance.mode} onChange={mode => save({ appearance: { ...appearance, mode } })}
            options={[['light', 'Light'], ['dark', 'Dark'], ['automatic', 'Auto']] as [Mode, string][]} />
        </Row>
        {appearance.mode === 'automatic' && <SubRow label={schedule}><span className="text-sm text-muted-foreground">Change in Studio</span></SubRow>}
        <Row icon={Layers01Icon} label="Surface" wraps>
          <Choice label="Surface" value={settings.surface} onChange={surface => save({ surface })}
            options={[['solid', 'Solid'], ['glass', 'Glass']] as [V1DisplaySettings['surface'], string][]} />
        </Row>
        <Row icon={PaintBoardIcon} label="Widget colour" wraps>
          <Choice label="Widget colour" value={settings.rendering} onChange={rendering => save({ rendering })}
            options={[['fullColor', 'Full colour'], ['tinted', 'Tinted']] as [V1DisplaySettings['rendering'], string][]} />
        </Row>
        <Row icon={ColorPickerIcon} label="Key colour">
          <Swatches label="Key colour" value={settings.keyColor} options={keyColors.map(item => [item.hex, item.name] as const)}
            onChange={keyColor => save({ keyColor })} />
        </Row>
        <Row icon={SquareRoundCornerIcon} label="Corners" wraps>
          <Pick label="Corners" value={settings.cornerScale} onChange={cornerScale => save({ cornerScale })}
            options={[0.5, 0.75, 1, 1.25, 1.5].map(value => ({ value, label: value === 1 ? 'Standard' : `${value * 100}%` }))} />
        </Row>
      </Section>

      <Section id="background">
        <BackgroundRows value={settings.background} keyColor={settings.keyColor} appearance={shown} onChange={background => save({ background })} />
      </Section>

      <Section id="screen">
        <Row icon={Sun03Icon} label="Brightness" wraps>
          <Level label="Brightness" min={30} max={100} step={5} value={settings.brightness} format={value => `${value}%`} onCommit={brightness => save({ brightness })} />
        </Row>
        <Row icon={Moon02Icon} label="Night dimming" note="Dims the screen after dark">
          <Switch aria-label="Night dimming" checked={settings.nightDimming.enabled}
            onCheckedChange={enabled => save({ nightDimming: { ...settings.nightDimming, enabled } })} />
        </Row>
        {settings.nightDimming.enabled && <SubRow label="Night level">
          <Level label="Night level" min={10} max={100} step={5} value={settings.nightDimming.level} format={value => `${value}%`}
            onCommit={level => save({ nightDimming: { ...settings.nightDimming, level } })} />
        </SubRow>}
        <Row icon={FullScreenIcon} label="Calibration"
          note={`${bounds.width} × ${bounds.height}${profile ? ` · ${profile.cols} × ${profile.rows} grid` : ''}`}>
          {profile && <Button variant="outline" size="lg" onClick={onCalibrate}>Calibrate…</Button>}
        </Row>
      </Section>

      <Section id="behaviour">
        <Row icon={Home01Icon} label="Return to Home" wraps>
          <Pick label="Return to Home" value={settings.idleReturnSeconds} options={idle}
            onChange={value => save({ idleReturnSeconds: value as V1DisplaySettings['idleReturnSeconds'] })} />
        </Row>
        {/* Event reactions (doc 29, HAK-326). Alarms are set in Studio, where only the Owner can turn them off. */}
        {normalKinds.map(kind => <Row key={kind} icon={SparklesIcon} label={v3EventKinds[kind].title} wraps>
          <Choice label={v3EventKinds[kind].title} value={settings.reactions[kind] ?? v3EventKinds[kind].suggests}
            onChange={reaction => save({ reactions: { ...settings.reactions, [kind]: reaction } })}
            options={[['cover', 'Cover'], ['rotate', 'Rotate'], ['off', 'Off']] as [V3Reaction, string][]} />
        </Row>)}
        <Row icon={Leaf01Icon} label="Low power" note="For older tablets">
          <Switch aria-label="Low power" checked={settings.lowPower} onCheckedChange={lowPower => save({ lowPower })} />
        </Row>
        <Row icon={Wifi01Icon} label="Connection status" note="This device only">
          <Switch aria-label="Connection status" checked={banners} onCheckedChange={onBanners} />
        </Row>
      </Section>

      <Section id="security">
        <Row icon={LockPasswordIcon} label="Settings PIN">
          <span className="font-mono text-sm text-muted-foreground">{runtime?.pin ? 'On · change in Studio' : 'Off · set in Studio'}</span>
        </Row>
      </Section>

      <Section id="about">
        <Row icon={ServerStack01Icon} label="Server"><span className="font-mono text-sm text-muted-foreground">{server}</span></Row>
        {revision && <Row icon={Tag01Icon} label="Version"><span className="font-mono text-sm text-muted-foreground">Revision {revision}</span></Row>}
        <Row icon={RefreshIcon} label="Reload" note="Restarts the display app">
          <Button variant="outline" size="lg" onClick={() => location.reload()}>Reload</Button>
        </Row>
        <Row icon={Unlink03Icon} label="Unpair" note="Shows the pairing screen again">
          <Button variant="destructive-outline" size="lg" onClick={() => setConfirming(true)}>Unpair…</Button>
        </Row>
      </Section>

      <p className="m-0 text-center text-sm text-muted-foreground">Swipe right to go back to your pages</p>
    </div>
    <AlertDialog open={confirming} onOpenChange={open => { if (!open && unpairing !== 'busy') { setConfirming(false); setUnpairing('') } }}>
      <AlertDialogPopup bottomStickOnMobile={false} className="max-w-md font-sans text-foreground" style={{ zoom }}>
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

/** The section nearest the top of the scrolling page, for the section list. */
const normalKinds = v3EventKindNames.filter(kind => v3EventKinds[kind].urgency === 'normal')

function useCurrentSection() {
  const [current, setCurrent] = useState<SectionId>('appearance')
  useEffect(() => {
    const page = document.querySelector('.react-display-settings-page')
    if (!page) return
    const update = () => {
      const top = page.getBoundingClientRect().top
      const zoom = Number(getComputedStyle(page).getPropertyValue('--settings-zoom')) || 1
      let found: SectionId = 'appearance'
      for (const section of sections) {
        const element = document.getElementById(`settings-${section.id}`)
        if (element && element.getBoundingClientRect().top - top <= 120 * zoom) found = section.id
      }
      // At the end of the page the last sections can't reach the top.
      if (page.scrollTop + page.clientHeight >= page.scrollHeight - 2) found = sections.at(-1)!.id
      setCurrent(found)
    }
    update()
    page.addEventListener('scroll', update, { passive: true })
    return () => page.removeEventListener('scroll', update)
  }, [])
  return current
}

function Section({ id, caption, children }: { id: SectionId; caption?: string; children: ReactNode }) {
  const title = sections.find(section => section.id === id)!.title
  return <section id={`settings-${id}`} aria-label={title} className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-2.5">
    <div className="flex items-baseline justify-between gap-4 px-1">
      <h3 className="m-0 font-mono text-[13px] font-normal tracking-[0.1em] text-muted-foreground uppercase">{title}</h3>
      {caption && <p className="m-0 font-mono text-[13px] text-muted-foreground">{caption}</p>}
    </div>
    <div className="divide-y divide-border rounded-2xl border border-border bg-background dark:bg-(--settings-card)">{children}</div>
  </section>
}

/** A top-level row: icon, label (and a short note), then the control. `wraps` puts a segmented control on its own line on a phone. */
function Row({ icon, label, note, wraps, children }: { icon: ShellGlyph; label: string; note?: string; wraps?: boolean; children?: ReactNode }) {
  return <div className={cn('flex min-h-15 items-center gap-x-4 gap-y-2.5 px-4.5 py-2', wraps && 'narrow:flex-wrap narrow:py-3')}>
    <ShellIcon icon={icon} className="shrink-0 text-muted-foreground" />
    <div className="me-auto min-w-0">
      <p className="m-0">{label}</p>
      {note && <p className="m-0 mt-0.5 text-sm text-muted-foreground">{note}</p>}
    </div>
    {children && <div className={cn('flex shrink-0 items-center', wraps && 'narrow:basis-full narrow:*:w-full narrow:*:max-w-none')}>{children}</div>}
  </div>
}

/** A follow-on row, indented to the labels above and without an icon. */
function SubRow({ label, children }: { label?: string; children?: ReactNode }) {
  return <div className="flex min-h-14 items-center gap-4 py-2 ps-[58px] pe-4.5">
    {label && <p className="m-0 me-auto min-w-0 text-muted-foreground">{label}</p>}
    {children}
  </div>
}

function BackgroundRows({ value, keyColor, appearance, onChange }: {
  value: V1Background | null; keyColor: string; appearance: 'light' | 'dark'; onChange: (value: V1Background | null) => void
}) {
  // Images and photos are picked in Studio (ADR-030). Choosing either here only points there; the current background
  // stays until one is set in Studio.
  const kinds: [string, string][] = [['none', 'None'], ['solid', 'Colour'], ['image', 'Image'], ['photos', 'Photos'], ['shader', 'Shader']]
  const [kind, setKind] = useState<string>(value?.type ?? 'none')
  useEffect(() => setKind(value?.type ?? 'none'), [value?.type])
  return <>
    <Row icon={Image02Icon} label="Type" wraps>
      <Pick label="Background" value={kind} options={kinds.map(([value, label]) => ({ value, label }))} onChange={next => {
        setKind(next)
        if (next === 'none') onChange(null)
        else if (next === 'solid') onChange({ type: 'solid', color: solidColors[1] })
        else if (next === 'shader') onChange({ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 })
      }} />
    </Row>
    {kind === 'image' && <SubRow label={value?.type === 'image' ? 'Uploaded image' : 'Upload or pick an image in Studio'}>
      {value?.type === 'image' && <span className="text-sm text-muted-foreground">Change in Studio</span>}
    </SubRow>}
    {kind === 'photos' && <SubRow label={value?.type === 'photos' ? photosLabel(value.source) : 'Pick photos in Studio'}>
      {value?.type === 'photos' && <span className="shrink-0 text-sm text-muted-foreground">Change in Studio</span>}
    </SubRow>}
    {kind === 'solid' && value?.type === 'solid' && <SubRow label="Colour">
      <Swatches label="Background colour" value={value.color} options={solidColors.map(color => [color, color] as const)}
        onChange={color => onChange({ type: 'solid', color })} />
    </SubRow>}
    {kind === 'shader' && value?.type === 'shader' && <ShaderRows value={value} keyColor={keyColor} appearance={appearance} onChange={onChange} />}
  </>
}

function photosLabel({ show, picks }: Extract<V1Background, { type: 'photos' }>['source']) {
  if (show === 'collections') return picks.map(pick => pick.label).join(', ')
  return picks.length === 1 ? '1 photo' : `${picks.length} photos`
}

function ShaderRows({ value, keyColor, appearance, onChange }: {
  value: Extract<V1Background, { type: 'shader' }>; keyColor: string; appearance: 'light' | 'dark'; onChange: (value: V1Background) => void
}) {
  const ramp = keyRamp(keyColor, appearance)
  const colors = value.colors ?? ramp
  return <>
    <RadioGroup aria-label="Shader" value={value.preset} className="grid grid-cols-4 gap-2.5 px-4.5 py-4"
      onValueChange={preset => { if (preset !== value.preset) onChange({ ...value, preset: preset as typeof value.preset }) }}>
      {v1ShaderPresets.map(preset => <RadioPrimitive.Root key={preset} value={preset} nativeButton render={<button type="button" />} data-slot="shader-option"
        className="relative aspect-video overflow-hidden rounded-[calc(10px*var(--hd2-corner-boost,1))] bg-cover bg-center text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-checked:ring-[3px] data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-background"
        style={{ backgroundImage: `url(${shaderPictures[`${preset}-${appearance}`]})` }}>
        <span aria-hidden className="absolute inset-0 mix-blend-color" style={{ backgroundImage: shaderFallback(colors) }} />
        <span className="absolute start-2 bottom-1.5 text-[13px] text-white [text-shadow:0_1px_2px_#000]">{shaderLabels[preset]}</span>
      </RadioPrimitive.Root>)}
    </RadioGroup>
    <SubRow label="Colours">
      <Choice label="Shader colours" value={value.colors ? 'custom' : 'key'} onChange={picked => {
        if (picked === 'key' && value.colors) onChange({ ...value, colors: null })
        if (picked === 'custom' && !value.colors) onChange({ ...value, colors: [...ramp] })
      }} options={[['key', 'Key colour'], ['custom', 'Custom']]} />
    </SubRow>
    {value.colors && <SubRow label="Custom colours">
      <div className="flex gap-2.5">{value.colors.map((color, index) => <ColorWell key={index} label={`Shader colour ${index + 1}`} value={color}
        onChange={next => onChange({ ...value, colors: value.colors!.map((item, at) => at === index ? next : item) })} />)}</div>
    </SubRow>}
    <SubRow label="Speed">
      <Level label="Speed" min={0} max={2} step={0.25} value={value.speed} format={speed => speed === 0 ? 'Still' : `${speed}×`}
        onCommit={speed => onChange({ ...value, speed })} />
    </SubRow>
  </>
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <RadioGroup aria-label={label} value={value} onValueChange={next => { if (next !== value) onChange(next as T) }}
    className="flex-row gap-0" render={<SegmentedControl size="lg" />}>
    {options.map(([key, text]) => <RadioPrimitive.Root key={key} value={key} nativeButton
      render={<SegmentedControlItem className="h-10 px-3.5 narrow:flex-1" />}>{text}</RadioPrimitive.Root>)}
  </RadioGroup>
}

function Pick<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void
}) {
  const zoom = useContext(SettingsZoom)
  return <Select items={options as { value: T; label: string }[]} value={value}
    onValueChange={next => { if (next !== null && next !== value) onChange(next as T) }}>
    <SelectTrigger aria-label={label} className="w-52 min-w-0"><SelectValue /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false} style={{ zoom, '--hd-popup-zoom': zoom } as CSSProperties}>{options.map(option => <SelectItem key={String(option.value)} value={option.value}>{option.label}</SelectItem>)}</SelectPopup>
  </Select>
}

/** Colour presets and a custom colour that saves once the picker settles. */
function Swatches({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  const preset = options.some(([hex]) => hex === value.toLowerCase())
  const ring = 'ring-2 ring-foreground ring-offset-2 ring-offset-background'
  const current = value.toLowerCase()
  return <div className="flex flex-wrap items-center justify-end gap-3 narrow:gap-2">
    <RadioGroup aria-label={label} value={preset ? current : ''} className="flex-row flex-wrap items-center gap-3 narrow:gap-2"
      onValueChange={hex => { if (typeof hex === 'string' && hex !== current) onChange(hex) }}>
      {options.map(([hex, name]) => <RadioPrimitive.Root key={hex} value={hex} aria-label={name} data-slot="swatch"
        className="size-8 cursor-pointer rounded-full border border-black/10 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-checked:ring-2 data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-background narrow:size-7"
        style={{ backgroundColor: hex }} />)}
    </RadioGroup>
    <ColorWell label={`Custom ${label.toLowerCase()}`} value={value} empty={preset} className={cn(!preset && ring)} onChange={onChange} />
  </div>
}

function ColorWell({ label, value, empty, className, onChange }: { label: string; value: string; empty?: boolean; className?: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <label data-slot="color-well" className={cn('relative grid size-8 cursor-pointer place-items-center rounded-full border text-muted-foreground narrow:size-7',
    empty ? 'border-dashed border-muted-foreground' : 'border-black/10', className)} style={empty ? undefined : { backgroundColor: draft ?? value }}>
    {empty && <span aria-hidden>+</span>}
    <input type="color" aria-label={label} className="absolute inset-0 size-full cursor-pointer opacity-0" value={draft ?? value}
      onChange={event => {
        const next = event.target.value.toLowerCase()
        setDraft(next)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => { setDraft(null); if (next !== value) onChange(next) }, 400)
      }} />
  </label>
}

/** A slider that saves when released, not on every step. */
function Level({ label, min, max, step, value, format, onCommit }: {
  label: string; min: number; max: number; step: number; value: number; format: (value: number) => string; onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  const first = (next: number | readonly number[]) => typeof next === 'number' ? next : next[0]!
  return <div className="flex w-[300px] max-w-[52vw] items-center gap-4">
    <Slider getAriaLabel={() => label} min={min} max={max} step={step} value={shown} className="min-w-0 flex-1 *:min-w-0"
      onValueChange={next => setDraft(first(next))}
      onValueCommitted={next => { const level = first(next); setDraft(null); if (level !== value) onCommit(level) }} />
    <span className="w-12 text-end font-mono text-sm tabular-nums">{format(shown)}</span>
  </div>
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
