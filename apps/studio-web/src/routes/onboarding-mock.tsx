import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"
import {
  Add01Icon, ArrowLeft02Icon, ArrowRight02Icon, Calendar03Icon, CheckmarkCircle02Icon, Clock01Icon, DashboardSquare01Icon, Globe02Icon, Home01Icon, Link01Icon,
  Location01Icon, PuzzleIcon, RulerIcon, SunCloud01Icon, TranslateIcon, Tv02Icon, UserAdd01Icon, ViewIcon, ViewOffIcon,
} from "@hugeicons/core-free-icons"
import { gridRect, gridPitch, referenceProfile, type V1Configuration } from "@haku/contracts"
import { assetSource } from "@haku/browser/v3"
import { previewData, standardRegistry } from "@haku/contracts/v3"
import { DisplayGrid, DisplaySurface, defaultDisplayStyle } from "@haku/renderer-react"
import "@haku/renderer-react/style.css"
import { WidgetPreview } from "@haku/renderer-react/v3"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { SettingsChoiceRow, SettingsSelectRow } from "@/components/haku/settings-card"
import { useQueryClient } from "@tanstack/react-query"
import { keys } from "@/api/queries"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { StudioSpaceContext, tileEnvironment } from "@/features/editor/catalog"
import { addPage, type EditorDraft } from "@/features/editor/model"
import { builtin, sampleCatalog } from "@/features/editor/sample"
import { EditorWorkspace } from "@/features/editor/workspace"
import { cn } from "@/lib/utils"
import { Brand } from "@/shell/app-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { useTheme } from "@/theme/theme"

// MOCK ONLY: the first-run flow in two layouts, drawn with Studio's parts and the real widgets on preview data.
// Nothing here talks to a server. `a` puts the form beside the screen, `b` puts it under the screen.

type Layout = "a" | "b"
type Provider = "weather" | "ha" | "google"
type Starter = "home" | "calendar" | "clock" | "blank"
type Shape = "landscape" | "portrait"
const steps = ["account", "household", "connect", "screen", "page", "editor", "done"] as const
type Step = typeof steps[number]
const stepNames: Record<Step, string> = { account: "Account", household: "Household", connect: "Connect", screen: "Screen", page: "First page", editor: "Editor", done: "Done" }
const setupSteps = 5

type Setup = {
  username: string; password: string
  place: string; hourCycle: "h23" | "h12"; units: "metric" | "imperial"; weekStart: "monday" | "sunday"
  connected: Provider[]
  shape: Shape; paired: boolean; name: string
  starter: Starter
}
const start: Setup = {
  username: "", password: "", place: "Singapore", hourCycle: "h23", units: "metric", weekStart: "monday",
  connected: [], shape: "landscape", paired: false, name: "Kitchen", starter: "home",
}

type Tile = { key: string; needs?: Provider[]; ghost: string; at: [col: number, row: number, cols: number, rows: number] }
const pages: Record<Exclude<Starter, "blank">, Record<Shape, Tile[]>> = {
  home: {
    landscape: [
      { key: "haku.stacked", ghost: "Clock", at: [0, 0, 4, 2] },
      { key: "haku.weather", needs: ["weather", "ha"], ghost: "Weather", at: [4, 0, 4, 2] },
      { key: "haku.climate", needs: ["ha"], ghost: "Climate", at: [8, 0, 2, 2] },
      { key: "haku.up-next", needs: ["google", "ha"], ghost: "Calendar", at: [0, 2, 3, 4] },
      { key: "haku.lamp", needs: ["ha"], ghost: "Lights", at: [3, 2, 2, 2] },
      { key: "haku.fan", needs: ["ha"], ghost: "Fan", at: [5, 2, 2, 2] },
      { key: "haku.hourly", needs: ["weather", "ha"], ghost: "Forecast", at: [3, 4, 4, 2] },
      { key: "haku.media", needs: ["ha"], ghost: "Music", at: [7, 2, 3, 3] },
      { key: "haku.warmth", needs: ["ha"], ghost: "Lights", at: [7, 5, 3, 1] },
    ],
    portrait: [
      { key: "haku.stacked", ghost: "Clock", at: [0, 0, 4, 2] },
      { key: "haku.climate", needs: ["ha"], ghost: "Climate", at: [4, 0, 2, 2] },
      { key: "haku.weather", needs: ["weather", "ha"], ghost: "Weather", at: [0, 2, 6, 2] },
      { key: "haku.up-next", needs: ["google", "ha"], ghost: "Calendar", at: [0, 4, 3, 4] },
      { key: "haku.media", needs: ["ha"], ghost: "Music", at: [3, 4, 3, 3] },
      { key: "haku.warmth", needs: ["ha"], ghost: "Lights", at: [3, 7, 3, 1] },
      { key: "haku.lamp", needs: ["ha"], ghost: "Lights", at: [0, 8, 2, 2] },
      { key: "haku.fan", needs: ["ha"], ghost: "Fan", at: [2, 8, 2, 2] },
      { key: "haku.switch", needs: ["ha"], ghost: "Switch", at: [4, 8, 2, 2] },
    ],
  },
  calendar: {
    landscape: [
      { key: "haku.big-date", ghost: "Date", at: [0, 0, 4, 2] },
      { key: "haku.month", needs: ["google", "ha"], ghost: "Month", at: [0, 2, 4, 4] },
      { key: "haku.up-next", needs: ["google", "ha"], ghost: "Up next", at: [4, 0, 6, 4] },
      { key: "haku.hourly", needs: ["weather", "ha"], ghost: "Forecast", at: [4, 4, 6, 2] },
    ],
    portrait: [
      { key: "haku.big-date", ghost: "Date", at: [0, 0, 6, 2] },
      { key: "haku.month", needs: ["google", "ha"], ghost: "Month", at: [0, 2, 6, 4] },
      { key: "haku.up-next", needs: ["google", "ha"], ghost: "Up next", at: [0, 6, 6, 4] },
    ],
  },
  clock: {
    landscape: [
      { key: "haku.stacked", ghost: "Clock", at: [0, 0, 6, 6] },
      { key: "haku.weather", needs: ["weather", "ha"], ghost: "Weather", at: [6, 0, 4, 2] },
      { key: "haku.up-next", needs: ["google", "ha"], ghost: "Calendar", at: [6, 2, 4, 4] },
    ],
    portrait: [
      { key: "haku.stacked", ghost: "Clock", at: [0, 0, 6, 6] },
      { key: "haku.weather", needs: ["weather", "ha"], ghost: "Weather", at: [0, 6, 6, 2] },
      { key: "haku.hourly", needs: ["weather", "ha"], ghost: "Forecast", at: [0, 8, 6, 2] },
    ],
  },
}
const profiles = { landscape: referenceProfile, portrait: { ...referenceProfile, cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800 } }
const tilesOf = (setup: Setup) => setup.starter === "blank" ? [] : pages[setup.starter][setup.shape]
const instance = (index: number) => `00000000-0000-4000-8000-0000000009${String(index).padStart(2, "0")}`
const definitionOf = (key: string) => [...sampleCatalog.values()].find(entry => entry.key === key)!.id
const wallStyle = { ...defaultDisplayStyle, appearance: "dark" as const, surface: "glass" as const }
const wallpaper = { type: "shader" as const, preset: "meshGradient" as const, colors: null, speed: 1 }

/** One made-up device per widget, holding the widget's own preview report, so the editor shows a page that is set up. */
const used = [...new Set(Object.values(pages).flatMap(shapes => Object.values(shapes).flatMap(tiles => tiles.map(tile => tile.key))))]
const resourceOf = (key: string) => `00000000-0000-4000-8000-0000000008${String(used.indexOf(key)).padStart(2, "0")}`
const boundResources = used.flatMap(key => Object.values(builtin(key).inputs).map(input => ({
  id: resourceOf(key), label: String(builtin(key).preview?.settings?.label ?? builtin(key).title), integrationName: "Home Assistant", availability: "ready", allowDeviceControl: true,
  capabilities: [input.capability], values: { [input.capability]: Object.values(previewData(builtin(key), "4x2", standardRegistry).reports)[0] },
})))

/** The page the flow is building, as the editor opens it. */
function draftOf(setup: Setup): EditorDraft {
  const empty: V1Configuration = { formatVersion: 1, defaultOrientation: setup.shape, profiles, pages: [], pageOrder: [], homePageId: null }
  const configuration = addPage(empty, "home", "Home")
  const page = configuration.pages[0]!
  tilesOf(setup).forEach((tile, index) => {
    const entry = sampleCatalog.get(definitionOf(tile.key))!
    page.widgets.push({ id: instance(index), definitionId: entry.id, 
      settings: { ...entry.manifest.preview?.settings } as never,
      bindings: Object.fromEntries(Object.entries(entry.manifest.inputs).map(([key, input]) => [key, input.multiple ? [resourceOf(tile.key)] : resourceOf(tile.key)])) })
    const [col, row, cols, rows] = tile.at
    page.layouts[setup.shape]!.placements.push({ instanceId: instance(index), col, row, cols, rows })
  })
  return { configuration, parking: [] }
}

/** Scales a screen of `width`×`height` to fit the space it is given. */
function Fit({ width, height, max = 1.4, children }: { width: number; height: number; max?: number; children: (scale: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const element = box.current!
    const observer = new ResizeObserver(() => setScale(Math.max(0, Math.min(max, (element.clientWidth - 32) / width, (element.clientHeight - 32) / height))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [width, height, max])
  return <div ref={box} className="grid size-full min-h-0 min-w-0 place-items-center overflow-hidden">{scale > 0 && children(scale)}</div>
}

function Ghost({ label }: { label: string }) {
  return <div className="grid size-full place-items-center rounded-[22px] border-[1.5px] border-dashed border-white/20 bg-white/[0.03] text-[13px] text-white/45">{label}</div>
}

/** The screen being set up. Each answer in the flow shows here: a tile is an outline until something can fill it. */
function Wall({ setup, step }: { setup: Setup; step: Step }) {
  const profile = profiles[setup.shape]
  const tiles = tilesOf(setup)
  const env = { hourCycle: setup.hourCycle, units: setup.units, firstWeekday: setup.weekStart === "monday" ? 1 : 0, locale: "en-GB" } as const
  const page = useMemo(() => draftOf(setup).configuration.pages[0]!, [setup.starter, setup.shape])
  const pairing = step === "screen" && !setup.paired
  const filled = (tile: Tile) => !tile.needs || tile.needs.some(item => setup.connected.includes(item))
  return <Fit width={profile.widthCssPx} height={profile.heightCssPx}>{scale =>
    <DisplayBezel size={Math.max(6, 13 * scale)} className="[&>.display-bezel-screen]:size-full" style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
      <div style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(${scale})`, transformOrigin: "top left" }} className="absolute top-0 left-0 [&>[data-haku-display-theme]]:size-full">
        <DisplaySurface style={{ ...wallStyle, cellPitch: gridPitch(profile) }}>
          <DisplayGrid page={page} layout={pairing || step === "account" ? { ...page.layouts[setup.shape]!, placements: [] } : page.layouts[setup.shape]} profile={profile} background={wallpaper} imageUrl={() => ""}
            renderWidget={(widget, rows, cols) => {
              const tile = tiles[Number(widget.id.slice(-2))]
              if (!tile) return null
              const manifest = builtin(tile.key)
              return filled(tile)
                ? <div key="on" className="onboarding-pop size-full"><WidgetPreview manifest={manifest} footprint={`${cols}x${rows}`} resolveAsset={assetSource}
                    env={{ ...tileEnvironment(profile, cols, rows), ...env, theme: "dark", backdrop: "dark", surface: "glass" }} /></div>
                : <Ghost label={tile.ghost} />
            }} />
        </DisplaySurface>
        {step === "account" && <Hello setup={setup} />}
        {pairing && <PairingScreen shape={setup.shape} />}
      </div>
    </DisplayBezel>}
  </Fit>
}

function Hello({ setup }: { setup: Setup }) {
  const profile = profiles[setup.shape]
  const at = gridRect(profile, { col: 2, row: 1, cols: 6, rows: 3 })
  const name = setup.username.trim()
  return <div className="absolute inset-0 text-white">
    <div className="absolute" style={{ left: at.x, top: at.y, width: at.width, height: at.height }}>
      <WidgetPreview manifest={builtin("haku.stacked")} footprint="6x3" resolveAsset={assetSource} env={{ ...tileEnvironment(profile, 6, 3), theme: "dark", backdrop: "dark", surface: "glass", hourCycle: "h23" }} />
    </div>
    <p className="absolute inset-x-0 bottom-[72px] text-center font-haku text-[28px] font-light">{name ? `Good morning, ${name}` : "Good morning"}</p>
  </div>
}

const pairingCode = "7QM 4NV"
function PairingScreen({ shape }: { shape: Shape }) {
  return <div className={cn("absolute inset-0 grid place-content-center justify-items-center gap-3 bg-black/35 font-haku text-white", shape === "portrait" && "gap-4")}>
    <p className="text-[20px] text-white/75">Add this screen in Haku Studio</p>
    <p className="font-mono text-[76px] leading-none tracking-[0.06em]">{pairingCode}</p>
    <p className="text-[15px] text-white/60">1280 × 800 · {shape === "portrait" ? "Portrait" : "Landscape"}</p>
  </div>
}

// ── Steps ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type StepProps = { setup: Setup; set: (next: Partial<Setup>) => void; wide: boolean }
const card = "overflow-hidden rounded-xl border border-haku-divider-subtle bg-card divide-y divide-haku-divider-subtle text-sm"

function Row({ icon, title, note, children }: { icon: ReactNode; title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return <div className="flex min-h-14 items-center gap-3 px-3.5 py-2.5">
    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-haku-divider-subtle bg-haku-raised text-haku-secondary">{icon}</span>
    <div className="me-auto min-w-0"><p className="truncate">{title}</p>{note && <p className="truncate text-xs text-haku-secondary">{note}</p>}</div>
    {children}
  </div>
}
const Tick = () => <StudioIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-haku-positive" />

function AccountStep({ setup, set, wide }: StepProps) {
  const [editing, setEditing] = useState(false)
  const [shown, setShown] = useState(false)
  return <div className={cn("grid gap-5", wide && "sm:grid-cols-2")}>
    <div className={cn(wide && "sm:col-span-2")}>
      {editing ? <Field><FieldLabel>Setup code</FieldLabel><Input autoFocus placeholder="Paste it from the server log" /></Field>
        : <div className={card}><Row icon={<StudioIcon icon={Link01Icon} />} title="Setup code" note="Filled in from your server’s link">
          <Tick /><Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Change</Button></Row></div>}
    </div>
    <Field><FieldLabel>Username</FieldLabel><Input value={setup.username} onChange={event => set({ username: event.target.value })} placeholder="kai" autoComplete="off" /></Field>
    <Field><FieldLabel>Password</FieldLabel>
      <div className="relative w-full"><Input type={shown ? "text" : "password"} value={setup.password} onChange={event => set({ password: event.target.value })} autoComplete="off" />
        <Button variant="ghost" size="icon-sm" className="absolute end-1 top-1/2 -translate-y-1/2" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
          <StudioIcon icon={shown ? ViewOffIcon : ViewIcon} /></Button></div>
      <FieldDescription>At least 12 characters.</FieldDescription></Field>
  </div>
}

const places: Record<string, { zone: string; region: string } & Pick<Setup, "hourCycle" | "units" | "weekStart">> = {
  Singapore: { zone: "Asia/Singapore", region: "English (Singapore)", hourCycle: "h23", units: "metric", weekStart: "monday" },
  London: { zone: "Europe/London", region: "British English", hourCycle: "h23", units: "metric", weekStart: "monday" },
  "New York": { zone: "America/New York", region: "American English", hourCycle: "h12", units: "imperial", weekStart: "sunday" },
}
function HouseholdStep({ setup, set, wide }: StepProps) {
  const place = places[setup.place]!
  const pick = (name: string) => { const { zone: _zone, region: _region, ...formats } = places[name]!; set({ place: name, ...formats }) }
  return <div className={cn("grid gap-5", wide && "sm:grid-cols-2")}>
    <div className={cn(card, "h-fit")}>
      <SettingsSelectRow icon={Location01Icon} label="Location" value={setup.place} items={Object.keys(places).map(value => ({ value, label: value }))} onChange={pick} />
      <SettingsSelectRow icon={Globe02Icon} label="Time zone" value={place.zone} items={[{ value: place.zone, label: place.zone }]} onChange={() => {}} />
      <SettingsSelectRow icon={TranslateIcon} label="Region" value={place.region} items={[{ value: place.region, label: place.region }]} onChange={() => {}} />
    </div>
    <div className={cn(card, "h-fit")}>
      <SettingsChoiceRow icon={Clock01Icon} label="Time" value={setup.hourCycle} options={{ h23: "24-hour", h12: "12-hour" }} onChange={hourCycle => set({ hourCycle })} />
      <SettingsChoiceRow icon={RulerIcon} label="Units" value={setup.units} options={{ metric: "Metric", imperial: "Imperial" }} onChange={units => set({ units })} />
      <SettingsChoiceRow icon={Calendar03Icon} label="Week starts" value={setup.weekStart} options={{ monday: "Monday", sunday: "Sunday" }} onChange={weekStart => set({ weekStart })} />
    </div>
  </div>
}

const found = [
  { title: "Signed in to Home Assistant", note: "homeassistant.local:8123" },
  { title: "14 lights and switches", note: "Kitchen, Living room and 3 more" },
  { title: "2 media players, 1 climate", note: "Living room speaker, Bedroom TV" },
  { title: "3 calendars", note: "Family, Work, School" },
]
function ConnectStep({ setup, set, wide }: StepProps) {
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState(setup.connected.includes("ha") ? found.length : 0)
  const has = (provider: Provider) => setup.connected.includes(provider)
  const add = (provider: Provider) => set({ connected: [...setup.connected.filter(item => item !== provider), provider] })
  useEffect(() => {
    if (!progress || progress >= found.length) return
    const timer = window.setTimeout(() => { if (progress === 1) add("ha"); setProgress(progress + 1) }, 850)
    return () => window.clearTimeout(timer)
  })
  if (open) return <div className={cn("grid gap-5", wide && "mx-auto w-full max-w-[460px]")}>
    {progress === 0 ? <>
      <Field><FieldLabel>Home Assistant address</FieldLabel><Input defaultValue="http://homeassistant.local:8123" /></Field>
      <div className="flex gap-2"><Button variant="jade" onClick={() => setProgress(1)}>Sign in with Home Assistant</Button><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </> : <>
      <div className={card}>{found.map((item, index) => index < progress
        ? <Row key={item.title} icon={<Tick />} title={item.title} note={item.note} />
        : index === progress ? <Row key={item.title} icon={<Spinner />} title="Looking around…" /> : null)}</div>
      {progress >= found.length && <Button variant="outline" className="justify-self-start" onClick={() => setOpen(false)}><StudioIcon icon={Add01Icon} />Connect something else</Button>}
    </>}
  </div>
  return <div className={cn(card, wide && "sm:grid sm:grid-cols-2 sm:divide-y-0 sm:[&>*]:border-haku-divider-subtle sm:[&>*:nth-child(-n+2)]:border-b sm:[&>*:nth-child(odd)]:border-e")}>
    <Row icon={<StudioIcon icon={SunCloud01Icon} />} title="Weather" note={`On already, for ${setup.place}`}><Tick /></Row>
    <Row icon={<StudioIcon icon={Home01Icon} />} title="Home Assistant" note={has("ha") ? "14 devices, 3 calendars" : "Lights, climate, music, sensors"}>
      {has("ha") ? <Tick /> : <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Connect</Button>}</Row>
    <Row icon={<StudioIcon icon={Calendar03Icon} />} title="Google Calendar" note={has("google") ? "Family, Work" : "Events from calendars you pick"}>
      {has("google") ? <Tick /> : <Button variant="outline" size="sm" onClick={() => add("google")}>Connect</Button>}</Row>
    <Row icon={<StudioIcon icon={PuzzleIcon} />} title="Something else" note="Bus arrivals, storage and more"><Button variant="outline" size="sm">Browse</Button></Row>
  </div>
}

function ScreenStep({ setup, set, wide }: StepProps) {
  const [seen, setSeen] = useState(setup.paired)
  const [without, setWithout] = useState(false)
  useEffect(() => { const timer = window.setTimeout(() => setSeen(true), 2600); return () => window.clearTimeout(timer) }, [])
  const name = <Field><FieldLabel>Name</FieldLabel><Input value={setup.name} onChange={event => set({ name: event.target.value })} /></Field>
  if (without) return <div className={cn("grid gap-5", wide && "mx-auto w-full max-w-[460px]")}>
    <Field><FieldLabel>Shape</FieldLabel><ChoiceSegments aria-label="Shape" value={setup.shape} onChange={shape => set({ shape, paired: true })} className="w-full" itemClassName="flex-1"
      options={[{ value: "landscape", label: "Landscape" }, { value: "portrait", label: "Portrait" }]} /></Field>
    {name}
    <Button variant="link" size="sm" className="h-auto justify-self-start px-0" onClick={() => { setWithout(false); set({ paired: false }) }}>Pair a screen instead</Button>
  </div>
  return <div className={cn("grid gap-5", wide && "sm:grid-cols-2")}>
    <div className="grid content-start gap-2">
      <p className="text-sm">On the screen, open</p>
      <p className="rounded-xl border border-haku-divider bg-haku-raised px-4 py-3 font-mono text-lg">haku.local/display</p>
      <Button variant="link" size="sm" className="h-auto justify-self-start px-0" onClick={() => { setWithout(true); set({ paired: true }) }}>I don’t have a screen yet</Button>
    </div>
    <div className="grid content-start gap-5">
      <div className={card}>{!seen ? <Row icon={<Spinner />} title="Waiting for a screen…" />
        : <Row icon={<StudioIcon icon={Tv02Icon} />} title={<span className="font-mono">{pairingCode}</span>} note="1280 × 800 · Chrome on Linux">
          {setup.paired ? <Tick /> : <Button variant="jade" size="sm" onClick={() => set({ paired: true })}>That’s mine</Button>}</Row>}</div>
      {setup.paired && name}
    </div>
  </div>
}

const starters: { value: Starter; label: string; note: string; icon: StudioGlyph }[] = [
  { value: "home", label: "Home", note: "A bit of everything", icon: DashboardSquare01Icon },
  { value: "calendar", label: "Calendar", note: "Month and what’s next", icon: Calendar03Icon },
  { value: "clock", label: "Clock", note: "Big and quiet", icon: Clock01Icon },
  { value: "blank", label: "Blank", note: "Start from nothing", icon: Add01Icon },
]
function PageStep({ setup, set, wide }: StepProps) {
  return <div role="radiogroup" aria-label="First page" className={cn("grid grid-cols-2 gap-3", wide && "sm:grid-cols-4")}>
    {starters.map(item => <button key={item.value} type="button" role="radio" aria-checked={setup.starter === item.value} onClick={() => set({ starter: item.value })}
      className="grid gap-3 rounded-xl border border-haku-divider-subtle bg-card p-3.5 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-checked:border-haku-primary aria-checked:ring-1 aria-checked:ring-haku-primary">
      <StudioIcon icon={item.icon} className="text-haku-secondary" />
      <span><span className="block">{item.label}</span><span className="block text-xs text-haku-secondary">{item.note}</span></span>
    </button>)}
  </div>
}

function DoneStep({ setup, wide }: StepProps) {
  return <div className={cn(card, wide && "mx-auto w-full max-w-[560px]")}>
    {!setup.connected.includes("ha") && <Row icon={<StudioIcon icon={Home01Icon} />} title="Connect Home Assistant" note="You skipped this"><Button variant="outline" size="sm">Connect</Button></Row>}
    <Row icon={<StudioIcon icon={Tv02Icon} />} title="Add another screen" note="Open haku.local/display on it"><Button variant="outline" size="sm">Add</Button></Row>
    <Row icon={<StudioIcon icon={UserAdd01Icon} />} title="Invite someone" note="They can edit pages too"><Button variant="outline" size="sm">Invite</Button></Row>
    <Row icon={<StudioIcon icon={PuzzleIcon} />} title="Find more widgets" note="From Extensions"><Button variant="outline" size="sm">Browse</Button></Row>
  </div>
}

const copy: Record<Exclude<Step, "editor">, { title: (setup: Setup) => string; note: (setup: Setup) => string }> = {
  account: { title: () => "Welcome to Haku", note: () => "Create the owner account. Setup takes about 5 minutes." },
  household: { title: () => "Where is home?", note: () => "We guessed from your browser. Every screen follows this." },
  connect: { title: () => "What should Haku show?", note: () => "Connect one now, or add more later." },
  screen: { title: setup => setup.paired ? `${setup.name || "Your screen"} is ready` : "Add your first screen", note: () => "A tablet, a Pi, or any browser on your network." },
  page: { title: () => "Pick a first page", note: () => "You can change all of it later." },
  done: { title: setup => `${setup.name || "Your screen"} is live`, note: () => "Changes you publish show up right away." },
}
const bodies = { account: AccountStep, household: HouseholdStep, connect: ConnectStep, screen: ScreenStep, page: PageStep, done: DoneStep }

// ── Editor tour ────────────────────────────────────────────────────────────────────────────────────────────────────

const tour = [
  { find: ".editor-bezel, .display-bezel-screen", title: "This is your page", text: "Drag a widget to move it. Pull its corner to resize.", side: "right" },
  { find: "[aria-label='Canvas tools']", title: "Add more here", text: "Widgets, and more pages to swipe between.", side: "top" },
  { find: "aside[aria-label$='inspector']", title: "Change how it looks", text: "Select a widget to pick its device, style and size.", side: "left" },
  { find: "[data-tour-publish]", title: "Put it on the screen", text: "Nothing changes on the screen until you publish.", side: "bottom" },
] as const

function Tour({ onEnd }: { onEnd: () => void }) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const item = tour[index]!
  useEffect(() => {
    const measure = () => setRect(document.querySelector(item.find)?.getBoundingClientRect() ?? null)
    measure()
    const timer = window.setInterval(measure, 200)
    return () => window.clearInterval(timer)
  }, [item])
  if (!rect) return null
  const pad = 6, width = 288, gap = 16
  const clamp = (value: number, high: number) => Math.max(12, Math.min(value, high))
  const at: CSSProperties = item.side === "top" ? { left: clamp(rect.left + rect.width / 2 - width / 2, innerWidth - width - 12), bottom: innerHeight - rect.top + gap }
    : item.side === "bottom" ? { left: clamp(rect.right - width, innerWidth - width - 12), top: rect.bottom + gap }
    : item.side === "left" ? { left: rect.left - width - gap, top: rect.top + 72 }
    : { left: clamp(rect.right - width - 24, innerWidth - width - 12), top: clamp(rect.bottom - 190, innerHeight - 240) }
  const last = index === tour.length - 1
  return <>
    <div aria-hidden className="pointer-events-none fixed z-40 rounded-2xl outline-2 outline-cta transition-all duration-300 motion-reduce:transition-none"
      style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 200vmax rgb(0 0 0 / 45%)" }} />
    <section role="dialog" aria-label={item.title} className="fixed z-50 grid gap-1 rounded-xl border border-haku-divider bg-popover p-4 text-sm text-popover-foreground shadow-xl" style={{ width, ...at }}>
      <h2 className="text-base">{item.title}</h2>
      <p className="text-haku-secondary">{item.text}</p>
      <div className="mt-3 flex items-center gap-2">
        <span className="me-auto font-mono text-xs text-haku-tertiary">{index + 1} / {tour.length}</span>
        {!last && <Button variant="ghost" size="sm" onClick={onEnd}>Skip</Button>}
        <Button variant="jade" size="sm" onClick={() => last ? onEnd() : setIndex(index + 1)}>{last ? "Got it" : "Next"}</Button>
      </div>
    </section>
  </>
}

// ── Layouts ────────────────────────────────────────────────────────────────────────────────────────────────────────

function Progress({ at }: { at: number }) {
  return <div role="img" aria-label={`Step ${at + 1} of ${setupSteps}`} className="flex gap-1.5">
    {Array.from({ length: setupSteps }, (_, index) => <span key={index} className={cn("h-1 w-5 rounded-full transition-colors", index <= at ? "bg-haku-primary" : "bg-haku-divider")} />)}
  </div>
}

const dots = "bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px]"

export default function OnboardingMock({ initialLayout = "a", initialStep = "account", bar = true }: { initialLayout?: Layout; initialStep?: Step; bar?: boolean }) {
  const [layout, setLayout] = useState<Layout>(initialLayout)
  const [step, setStep] = useState<Step>(initialStep)
  const at = steps.indexOf(initialStep)
  const [setup, setSetup] = useState<Setup>(() => ({ ...start, connected: at > 3 ? ["weather", "ha"] : at > 0 ? ["weather"] : [], paired: at > 3 }))
  const [touring, setTouring] = useState(true)
  const { theme, setTheme } = useTheme()
  const roomy = useMediaQuery("(width >= 1024px)")
  const set = (next: Partial<Setup>) => setSetup(current => ({ ...current, ...next }))
  const index = steps.indexOf(step)
  function go(next: Step) {
    const to = steps.indexOf(next)
    // Jumping ahead fills in what the skipped steps would have.
    setSetup(current => ({ ...current,
      connected: to > 0 && !current.connected.includes("weather") ? [...current.connected, "weather"] : current.connected,
      paired: to > 3 ? true : current.paired }))
    if (next === "editor") setTouring(true)
    setStep(next)
  }
  const client = useQueryClient()
  // The editor follows the household like a signed-in Studio does.
  useEffect(() => { client.setQueryData(keys.household, { version: "1", location: null, timeZone: places[setup.place]!.zone.replace(" ", "_"), timeZoneSet: true,
    formats: { locale: "en-GB", hourCycle: setup.hourCycle, units: setup.units, weekStart: setup.weekStart } }) }, [client, setup])
  const forward = () => go(step === "page" && !roomy ? "done" : step === "done" ? "account" : steps[index + 1]!)
  const back = () => go(step === "done" ? "page" : steps[index - 1]!)

  const primary = {
    account: "Create account", household: "Looks right", connect: "Continue", screen: "Continue", page: roomy ? "Open in the editor" : `Publish to ${setup.name}`,
    editor: "", done: "Go to Overview",
  }[step]
  const blocked = step === "screen" && !setup.paired
  const skip = step === "connect" && !setup.connected.some(item => item !== "weather")
  const Body = step === "editor" ? null : bodies[step]
  const actions = <>
    {index > 0 && <Button variant="outline" onClick={back}><StudioIcon icon={ArrowLeft02Icon} />Back</Button>}
    <span className="me-auto" />
    {step === "screen" && blocked && <Button variant="ghost" onClick={() => go("page")}>Skip</Button>}
    <Button variant={skip ? "outline" : "jade"} disabled={blocked} onClick={forward}>{skip ? "Skip for now" : primary}<StudioIcon icon={ArrowRight02Icon} /></Button>
  </>
  const heading = step !== "editor" && <div className={cn("grid gap-2", layout === "b" && "sm:text-center")}>
    <h1 className="text-[28px] leading-9 font-normal tracking-[-0.01em]">{copy[step].title(setup)}</h1>
    <p className="text-sm text-haku-secondary">{copy[step].note(setup)}</p>
  </div>

  return <div className="studio-shell-type flex h-dvh flex-col text-haku-primary">
    <style>{`@keyframes onboarding-pop{from{opacity:0;transform:scale(.94)}}.onboarding-pop{animation:onboarding-pop .5s cubic-bezier(.2,0,0,1) both}@keyframes onboarding-in{from{opacity:0;transform:translateY(8px)}}.onboarding-in{animation:onboarding-in .35s cubic-bezier(.2,0,0,1) both}@media(prefers-reduced-motion:reduce){.onboarding-pop,.onboarding-in{animation:none}}`}</style>
    {bar && <nav aria-label="Mock controls" className="z-[60] flex shrink-0 items-center gap-3 overflow-x-auto bg-[#4cd2ab] px-3 py-1.5 text-xs text-[#0b0c0e]">
      <span className="shrink-0 font-medium max-sm:hidden">Mock</span>
      {(["a", "b"] as const).map(value => <button key={value} type="button" aria-pressed={layout === value} onClick={() => setLayout(value)}
        className="shrink-0 cursor-pointer rounded-md px-2 py-1 aria-pressed:bg-[#0b0c0e] aria-pressed:text-white">{value === "a" ? "A · Side by side" : "B · Screen on top"}</button>)}
      <span className="h-4 w-px shrink-0 bg-black/30" />
      {steps.map(value => <button key={value} type="button" aria-pressed={step === value} onClick={() => go(value)}
        className="shrink-0 cursor-pointer rounded-md px-1.5 py-1 aria-pressed:bg-black/15 aria-pressed:font-medium">{stepNames[value]}</button>)}
      <button type="button" className="ms-auto shrink-0 cursor-pointer rounded-md px-2 py-1" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Light" : "Dark"}</button>
    </nav>}
    {step === "editor" ? <div className="relative min-h-0 flex-1 overflow-hidden [&_.min-h-dvh]:min-h-0 ">
      <div className="h-full [&>*]:h-full!"><StudioSpaceContext.Provider value="mock"><EditorWorkspace key={`${setup.starter}-${setup.shape}`} name={setup.name} initial={draftOf(setup)} catalog={sampleCatalog} resources={boundResources}
        displayStyle={wallStyle} displaySettings={{ summary: "Dark · Glass", open: () => {}, background: wallpaper }}
        controls={<Button variant="jade" data-tour-publish="" onClick={() => go("done")}>Review &amp; publish</Button>} /></StudioSpaceContext.Provider></div>
      {touring && <Tour onEnd={() => setTouring(false)} />}
    </div>
    : layout === "a" ? <main className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
      <section className="flex min-h-0 flex-1 flex-col bg-background lg:w-[46%] lg:max-w-[600px] lg:flex-none lg:border-e lg:border-haku-divider-subtle">
        <div className="flex h-16 shrink-0 items-center justify-between px-5 max-lg:hidden lg:px-10 lg:pt-4"><Brand label="Haku" />{index < setupSteps && <Progress at={index} />}</div>
        <div key={step} className="onboarding-in grid min-h-0 flex-1 content-start gap-7 overflow-y-auto px-5 py-6 lg:px-10 lg:pt-[9vh]">{heading}{Body && <Body setup={setup} set={set} wide={false} />}</div>
        <footer className="flex shrink-0 items-center gap-2 border-t border-haku-divider-subtle px-5 py-4 lg:px-10">{actions}</footer>
      </section>
      <section aria-label="Your screen" className={cn("flex h-[30dvh] min-w-0 shrink-0 flex-col lg:h-auto lg:flex-1 lg:shrink lg:p-10", dots)}>
        <div className="flex items-center justify-between px-5 pt-4 lg:hidden"><Brand label="Haku" />{index < setupSteps && <Progress at={index} />}</div>
        <div className="min-h-0 flex-1"><Wall setup={setup} step={step} /></div>
      </section>
    </main>
    : <main className={cn("flex min-h-0 flex-1 flex-col", dots)}>
      <header className="flex h-16 shrink-0 items-center justify-between px-5 lg:px-8"><Brand label="Haku" />{index < setupSteps && <Progress at={index} />}</header>
      <section aria-label="Your screen" className="min-h-[24dvh] flex-1 px-4"><Wall setup={setup} step={step} /></section>
      <section className="max-h-[62dvh] shrink-0 overflow-y-auto px-5 pt-4 pb-6">
        <div key={step} className="onboarding-in mx-auto grid max-w-[820px] gap-6">{heading}{Body && <Body setup={setup} set={set} wide />}<div className="flex items-center gap-2">{actions}</div></div>
      </section>
    </main>}
  </div>
}
