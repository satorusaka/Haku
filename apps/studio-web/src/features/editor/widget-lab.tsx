import { assetSource } from '@haku/browser/sample-pictures'
import { Field, FieldLabel } from "@/components/ui/field"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { connect, fixtureEnvironment, documentClock, slotContent, type Artifact, type Connection, type LabReactions as LabReactionsState, type PublishedSlot, type Resource } from "@haku/browser/widget-lab"
import { guidelineHints, isWidget, previewHints, resolveComplication, displayEventKinds, widgetFootprintCovers, widgetFootprintSpan, widgetPagePresets, worstCaseComplication, type ComplicationManifest, type WidgetManifest } from "@haku/contracts/widgets"
import { WidgetPage, WidgetPreview, sceneClockDemand } from "@haku/renderer-react/widgets"
import "@haku/renderer-react/widgets.css"
import { IconPicker } from "./settings/icon-picker"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DevelopmentPreview } from "@/features/overview/development-preview"
import { FitInspector } from "./fit-inspector"
import { CatalogPreview, catalogFootprint } from "./widget-catalog-preview"
import { ComplicationsSection, SlotMenu } from "./full-page/complications"
import { EventsSection } from "./full-page/events"
import { slotsOf } from "./full-page/slots"
import mark from "@/shell/haku-mark.svg"

type Option = { value: string; label: string }
function Choice({ name, options, value, change }: {
  name: string; options: Option[]; value?: string; change: (value: string) => void
}) {
  return <Select items={options} value={value ?? null} onValueChange={next => { if (next) change(next) }}>
    <SelectTrigger aria-label={name}><SelectValue placeholder="Select…" /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false}>{options.map(o =>
      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectPopup>
  </Select>
}

type Lab = { session: Connection; catalog: Artifact[]; resources: Resource[] }
export default function WidgetLab() {
  const dashboard = new URLSearchParams(location.search).has("dashboard")
  const [lab, setLab] = useState<Lab>()
  const [problem, setProblem] = useState("")
  const [selected, setSelected] = useState("")
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    void connect().then(async session => {
      const [catalog, resources] = await Promise.all([session.packages(), session.resources()])
      if (live) setLab({ session, catalog, resources })
    }).catch(e => { if (live) setProblem(String(e)) })
    return () => { live = false }
  }, [])

  async function install(source: File) {
    if (!lab) return
    setBusy(true)
    setProblem("")
    try {
      const artifact = await lab.session.install(await source.text())
      setLab({ ...lab, catalog: await lab.session.packages(), resources: await lab.session.resources() })
      setSelected(artifact.digest)
    } catch (e) { setProblem(String(e)) }
    finally { setBusy(false) }
  }

  const artifact = lab?.catalog.find(p => p.digest === selected) ?? lab?.catalog[0]
  return <main className="min-h-dvh bg-background text-foreground text-sm">
    <header className="flex items-center gap-3 border-b px-6 py-4">
      <img width="24" height="24" src={mark} alt="Haku" />
      <h1 className="font-medium">Studio <span className="mx-2 text-muted-foreground">/</span> Widget lab</h1>
      <span className="hidden text-muted-foreground sm:inline">Development · Uncalibrated</span>
      <a className="ml-auto text-xs underline" href={dashboard ? "?" : "?dashboard"}>{dashboard ? "Editor" : "Overview"}</a>
      <input hidden type="file" accept=".json" aria-label="Package file" ref={file} onChange={e => {
        const source = e.target.files?.[0]
        if (source) void install(source)
        e.target.value = ""
      }} />
      <Button className="ml-auto" variant="outline" disabled={!lab} loading={busy}
        onClick={() => file.current?.click()}>Import JSON</Button>
    </header>
    {problem && <p role="alert" className="break-words border-b p-4 text-destructive">{problem}</p>}
    {lab && dashboard ? <DevelopmentPreview session={lab.session} /> : lab && artifact ? <div className="grid min-h-[75dvh] md:grid-cols-[13rem_1fr]">
      <nav className="space-y-1 border-r p-3" aria-label="Widget packages">
        <EventTester lab={lab} />
        <LabReactions lab={lab} />
        <h2 className="mb-4 px-3 pt-2 text-xs text-muted-foreground">Packages</h2>
        {lab.catalog.map(p => <Button key={p.digest} variant={artifact.digest === p.digest ? "secondary" : "ghost"}
          className="w-full justify-start gap-3 text-left sm:h-16 h-16" aria-pressed={artifact.digest === p.digest}
          onClick={() => setSelected(p.digest)}>
          {/* Each widget shows itself from its own preview (doc 30), at its first size, never as Setup. */}
          {isWidget(p.manifest) && <CatalogPreview manifest={p.manifest} footprint={catalogFootprint(p.manifest)}
            registry={lab.session.registry} box={{ width: 48, height: 48 }} />}
          <span className="min-w-0 truncate">{p.manifest.title}
            <span className="block truncate font-mono text-xs text-muted-foreground">
              {p.manifest.kind === "complication" ? `${p.manifest.shape} complication · ` : ""}{p.manifest.key} · {p.manifest.release}</span>
          </span></Button>)}
      </nav>
      {isWidget(artifact.manifest)
        ? <PlacementEditor key={artifact.digest} artifact={{ ...artifact, manifest: artifact.manifest }} lab={lab} />
        : <ComplicationPreview key={artifact.digest} manifest={artifact.manifest} digest={artifact.digest} lab={lab} />}
    </div> : !problem && <div className="grid min-h-[65dvh] place-content-center gap-2 px-8 text-center">
      <h2 className="text-xl font-medium">{lab ? "Import your first widget" : "Connecting to the development server…"}</h2>
      {lab && <p className="text-muted-foreground">Choose a compiled widget package to preview it with simulated data.</p>}
    </div>}
  </main>
}

/**
 * Send test (doc 29, HAK-263): raise or resolve a simulated event so the lab Display opens and closes its cover. The real
 * Studio gets this on the integration's Events tab (HAK-264).
 */
function EventTester({ lab }: { lab: Lab }) {
  const kinds = Object.entries(displayEventKinds)
  const [kind, setKind] = useState(kinds[0]![0])
  const fitting = lab.resources.filter(r => r.capability === displayEventKinds[kind as keyof typeof displayEventKinds].capability)
  const [resource, setResource] = useState<string>()
  const [status, setStatus] = useState("")
  const chosen = resource ?? fitting[0]?.id
  async function send(phase: "raise" | "resolve") {
    if (!chosen) return
    try {
      const event = await lab.session.raise(kind, chosen, phase)
      setStatus(phase === "raise" ? `Raised · ${event.source}` : `Resolved · closes in ${event.lingerMs / 1000} s`)
    } catch (e) { setStatus(String(e)) }
  }
  return <section aria-label="Send test event" className="mb-4 grid gap-2 border-b px-1 pb-4">
    <h2 className="px-2 pt-2 text-xs text-muted-foreground">Test events</h2>
    <Choice name="Event kind" value={kind} change={value => { setKind(value); setResource(undefined) }}
      options={kinds.map(([value, spec]) => ({ value, label: spec.title }))} />
    <Choice name="Event resource" value={chosen} change={setResource} options={fitting.map(r => ({ value: r.id, label: r.label }))} />
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" size="sm" disabled={!chosen} onClick={() => void send("raise")}>Send test</Button>
      <Button variant="ghost" size="sm" disabled={!chosen} onClick={() => void send("resolve")}>Stop</Button>
    </div>
    {status && <p role="status" className="px-2 text-xs text-muted-foreground">{status}</p>}
  </section>
}

// HAK-264: who reacts to what, as the integration's Events tab and each display's Events list will show it. The lab has
// no sign-in, so it says whom it acts as.
function LabReactions({ lab }: { lab: Lab }) {
  const [state, setState] = useState<LabReactionsState>()
  const [role, setRole] = useState<"owner" | "editor">("owner")
  const [status, setStatus] = useState("")
  const load = () => lab.session.reactions().then(setState, e => setStatus(String(e)))
  useEffect(() => { void load() }, [lab.session])
  if (!state) return null
  return <div className="mb-4 grid gap-3 border-b px-2 pb-4 text-sm">
    <Choice name="Acting as" value={role} change={value => setRole(value as "owner" | "editor")}
      options={[{ value: "owner", label: "Acting as Owner" }, { value: "editor", label: "Acting as Editor" }]} />
    <EventsSection kinds={state.kinds} displays={state.displays} role={role} onChange={async (kind, scope, reaction) => {
      try { await lab.session.setReaction(kind, scope, reaction, role); setStatus(""); await load() } catch (e) { setStatus(String(e)) }
    }} />
    {status && <p role="status" className="text-xs text-destructive">{status}</p>}
  </div>
}

// Doc 29: a complication has no layouts, so the lab shows what a face would receive for it: the resolved content at the
// fixture clock, and the worst case that slots are measured with.
function ComplicationPreview({ manifest, digest, lab }: { manifest: ComplicationManifest; digest: string; lab: Lab }) {
  const { session } = lab
  const [bindings, setBindings] = useState<Record<string, string>>({})
  const hours = new URLSearchParams(location.search).get("hours") === "12" ? "h12" as const : "h23" as const
  const format = { locale: "en-GB", timeZone: session.hello.zone, hourCycle: hours }
  const read = (ref: string) => {
    const [alias = "", ...path] = ref.split(".")
    let value: unknown = alias === "$sun" ? session.hello.sun ?? undefined
      : alias === "$settings" ? Object.fromEntries(Object.entries(manifest.settings).map(([key, s]) => [key, s.default]))
      : lab.resources.find(r => r.id === bindings[alias] && r.availability !== "unavailable")?.report ?? undefined
    for (const key of path) value = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined
    return value
  }
  const ready = Object.entries(manifest.inputs).every(([key, input]) => input.optional || bindings[key])
  const now = resolveComplication(manifest, read, new Date(session.hello.clock), format)
  const worst = worstCaseComplication(manifest, session.registry)
  const rows: [string, string | undefined][] = [["Text", now.text], ["Label", now.label], ["Short", now.short], ["Spoken", now.spoken]]
  return <section className="grid gap-6 p-6 lg:grid-cols-[1fr_20rem]" aria-label="Complication preview">
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <h2 className="mr-auto text-lg font-medium">{manifest.title}</h2>
        <span className="rounded-md border px-2 py-0.5 text-xs text-muted-foreground">{manifest.shape} complication</span>
      </div>
      <p className="text-muted-foreground">Complications have no layout of their own. A Full Page widget shows this content in a slot, in its own type and colour.</p>
      {ready ? <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2" data-complication={digest}>
        {rows.filter(([, value]) => value !== undefined).map(([name, value]) => <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt><dd className="font-mono">{value}</dd></div>)}
        <dt className="text-muted-foreground">State</dt><dd>{now.unavailable ? "Unavailable, the face shows the short form, faded" : "Available"}</dd>
        {manifest.content.icon && <><dt className="text-muted-foreground">Icon</dt><dd className="font-mono">{manifest.content.icon}</dd></>}
        {manifest.tap && <><dt className="text-muted-foreground">Tap</dt><dd className="font-mono">{manifest.tap.action.input}.{manifest.tap.action.name}</dd></>}
      </dl> : <p className="text-muted-foreground">Choose a resource for each input.</p>}
      <div className="space-y-2">
        <h3 className="text-xs text-muted-foreground">Worst case, used to measure slots</h3>
        <p className="font-mono" data-worst-case>{worst.text}{worst.label ? ` · ${worst.label}` : ""} · {worst.short}</p>
      </div>
      <p className="text-xs text-muted-foreground">Fixture clock {new Date(session.hello.clock).toLocaleString("en-GB", { timeZone: session.hello.zone })} · {session.hello.zone}</p>
    </div>
    <aside className="space-y-3" aria-label="Inputs">
      {Object.keys(manifest.inputs).length === 0 && <p className="text-muted-foreground">No inputs. This complication reads host scopes only.</p>}
      {Object.entries(manifest.inputs).map(([key, input]) => <Field key={key} className="items-stretch gap-1">
        <FieldLabel className="font-normal">{key}</FieldLabel>
        <Choice name={key} value={bindings[key]} change={id => setBindings({ ...bindings, [key]: id })}
          options={lab.resources.filter(r => r.capability === input.capability).map(r => ({ value: r.id, label: r.label }))} />
      </Field>)}
    </aside>
  </section>
}

/** Every exact size a layout key covers: `4x2..5x3` is 4x2, 4x3, 5x2, 5x3; one size or `page` is itself. */
function widgetFootprintSizes(key: string): string[] {
  const span = widgetFootprintSpan(key)
  if (!span) return [key]
  const sizes: string[] = []
  for (let cols = span.cols[0]; cols <= span.cols[1]; cols++) for (let rows = span.rows[0]; rows <= span.rows[1]; rows++) sizes.push(`${cols}x${rows}`)
  return sizes
}

function PlacementEditor({ artifact, lab }: { artifact: Artifact & { manifest: WidgetManifest }; lab: Lab }) {
  const { manifest, digest } = artifact
  const { session } = lab
  // A placed tile has one exact size: a range layout (doc 36) offers every size it covers, smallest first.
  const footprints = [...new Set(manifest.layouts.flatMap(l => widgetFootprintSizes(l.footprint)))]
  const [footprint, setFootprint] = useState(footprints[0]!)
  const [options, setOptions] = useState(() => new URLSearchParams(location.search))
  const [bindings, setBindings] = useState<Record<string, string>>({})
  const [settings, setSettings] = useState<Record<string, unknown>>({})
  const [slots, setSlots] = useState<Record<string, string>>({})
  const [simulated, setSimulated] = useState<Record<string, Resource>>({})
  const [trace, setTrace] = useState("")
  const [error, setError] = useState("")
  const [published, setPublished] = useState("")
  const [busy, setBusy] = useState(false)
  const resources = Object.fromEntries(lab.resources.flatMap(r =>
    Object.keys(bindings).filter(k => bindings[k] === r.id).map(k => [k, simulated[k] ?? r] as const)))
  const ready = Object.entries(manifest.inputs).every(([key, input]) => input.optional || resources[key])
  const fixture = fixtureEnvironment(session, footprint, options)
  // A widget that reads only date fields wakes at the household's midnight, not every minute (HAK-287).
  const clock = documentClock(document, ready && options.get("clock") === "live" ? sceneClockDemand(manifest, footprint) : undefined, fixture.timeZone)
  const sceneNow = useSyncExternalStore(clock.subscribe,clock.getSnapshot)
  const env = { ...fixture, sceneNow }
  const host = useRef<HTMLDivElement>(null)
  const { locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion } = env
  // Doc 29: the lab fills a page layout's slots with imported complications, from the inspector's Complications rows or
  // by tapping a slot on the face (HAK-261). Their inputs bind to the first matching resource.
  const page = footprint === "page"
  const slotChoices = page ? Object.fromEntries(Object.entries(slots).flatMap(([name, choice]) => {
    const item = lab.catalog.find(p => p.digest === choice)?.manifest
    if (!item || item.kind !== "complication") return []
    const bound = Object.fromEntries(Object.entries(item.inputs).flatMap(([alias, input]) => {
      const resource = lab.resources.find(r => r.capability === input.capability)
      return resource ? [[alias, resource.id]] : []
    }))
    return [[name, { key: item.key, release: item.release, bindings: bound, settings: {} }]]
  })) : {}
  const previewSlots: Record<string, PublishedSlot> = Object.fromEntries(Object.entries(slotChoices).map(([name, choice]) => {
    const artifact = lab.catalog.find(p => p.manifest.key === choice.key && p.manifest.release === choice.release)!
    const bound = Object.fromEntries(Object.entries(choice.bindings).map(([alias, id]) => [alias, lab.resources.find(r => r.id === id)!]))
    return [name, { ...choice, digest: artifact.digest, manifest: artifact.manifest as PublishedSlot["manifest"], resources: bound }]
  }))
  const complications = slotContent({ complications: previewSlots }, env)
  const placement = { footprint, bindings, settings, complications: slotChoices, environment: { locale, theme, tinted, keyColor, font, hourCycle, firstWeekday, lowPower, reducedMotion } }
  const stamp = JSON.stringify(placement)

  // HAK-263: a widget that presents an event kind can be published as that kind's cover.
  const [coverStamp, setCoverStamp] = useState("")
  async function publish(target: "page" | "cover" = "page", event?: string) {
    setBusy(true)
    setError("")
    try {
      const revision = await session.publish(manifest, { ...placement, target, ...(event ? { event } : {}) })
      if (target !== "page") {
        if (revision.digest !== digest) throw Error("Published artifact changed. Reload the catalog.")
        setCoverStamp(stamp + event)
        return
      }
      if (revision.digest !== digest) throw Error("Published artifact changed. Reload the catalog.")
      setSimulated(revision.resources)
      setTrace("")
      setPublished(stamp)
    } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  return <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_19rem]">
    <section className="flex min-w-0 flex-col gap-5 p-6">
      <div className="flex flex-wrap items-center gap-2 [&>button]:w-auto [&>button]:min-w-24">
        <h2 className="mr-auto text-lg font-medium">{manifest.title}</h2>
        {page && <span className="rounded-md border px-2 py-1 text-xs text-muted-foreground" aria-label="Size class" data-page-size={env.pageSize}>
          {env.pageSize ? env.pageSize[0]!.toUpperCase() + env.pageSize.slice(1) : ""} · {env.width} × {env.height}</span>}
        {Object.entries({ zoom: page ? ["100","75","125","150","200"] : ["100","75"], theme: ["dark","light","tinted"], key: ["jade","iris"], power: ["normal","low"], locale: ["en-GB","ja-JP"], week: ["mon","sun","sat"], orientation: ["landscape","portrait"], font: ["sans","mono"],
          // Doc 32: a Full Page previews at a named display shape, at real size; zoom moves it between size classes.
          ...page ? { size: widgetPagePresets.map(preset => preset.width + "x" + preset.height) } : {} }).map(([name, items]) =>
          <Choice key={name} name={name} options={items.map(value => ({ value, label: name === "zoom" ? value + "%"
            : name === "size" ? (widgetPagePresets.find(preset => preset.width + "x" + preset.height === value)?.label ?? value) + " · " + value.replace("x", " × ") : value }))}
            value={options.get(name) ?? items[0]} change={value => {
              const next = new URLSearchParams(options)
              next.set(name, value)
              history.replaceState(history.state, "", "?" + next)
              setOptions(next)
            }} />)}
      </div>
      <div className="grid min-h-80 flex-1 place-items-center overflow-auto rounded-xl border bg-muted/25"
        style={{ backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)", backgroundSize: "16px 16px", placeItems: "safe center" }}>
        {ready ? <div ref={host} data-artifact={digest} className={page ? "studio-full-page" : undefined} style={{ width: env.width, height: env.height }}>
          <WidgetPage resolveAsset={assetSource} key={stamp} {...{ manifest, settings, footprint, env, resources, complications }} registry={session.registry} slotTargets={page}
            onIntent={async intent => {
              const current = resources[intent.input]
              if (!current || !current.actions.includes(intent.action)) throw Error("Unavailable action")
              setTrace(JSON.stringify(intent))
              setSimulated(prev => ({ ...prev, [intent.input]: { ...current, report: { ...current.report, ...intent.args, ...current.simulatedEffects?.[intent.action] } } }))
            }} />
        </div> : <figure className="grid justify-items-center gap-3">
          {/* Until every input is bound, show the widget from its own preview, never an empty or Setup tile (HAK-248). */}
          <div data-preview={digest} style={{ width: env.width, height: env.height }}>
            <WidgetPreview resolveAsset={assetSource} manifest={manifest} footprint={footprint} registry={session.registry}
              settings={settings} env={{ ...fixture, sceneNow: undefined }} />
          </div>
          <figcaption className="rounded-lg bg-background px-3 py-1 text-xs text-muted-foreground">Sample data · bind a resource to preview it live</figcaption>
        </figure>}
      </div>
      <div className="flex justify-between gap-2 font-mono text-xs text-muted-foreground">
        <span>{env.width} × {env.height} px</span><span title={digest}>SHA-256 · {digest.slice(0, 12)}</span>
      </div>
      {ready && page && <SlotMenu host={host} slots={slotsOf(manifest)} catalog={lab.catalog} value={slots}
        onChange={(name, value) => setSlots({ ...slots, [name]: value })} />}
      {ready && <FitInspector host={host} stamp={stamp + options.toString()} />}
      <output className="break-all text-xs text-muted-foreground">{trace ? "Simulated intent · " + trace : "Preview actions stay in Studio."}</output>
    </section>
    <aside className="space-y-5 border-l p-6">
      <h2 className="font-medium">Placement</h2>
      <div className="flex flex-col gap-2">Footprint
        <Choice name="Footprint" value={footprint} change={value => { setFootprint(value); setSimulated({}); setTrace("") }}
          options={footprints.map(f => ({ value: f, label: f === "page" ? "Full Page" : f.replace("x"," × ") }))} />
      </div>
      {page && <ComplicationsSection slots={slotsOf(manifest)} catalog={lab.catalog} value={slots}
        onChange={(name, value) => setSlots({ ...slots, [name]: value })} />}
      {Object.entries(manifest.inputs).map(([key, input]) =>
        <div key={key} className="flex flex-col gap-2">
          <span className="break-all font-mono text-xs">{input.capability}</span>
          <Choice name={key} value={bindings[key]} options={lab.resources.filter(r => r.capability === input.capability)
            .map(r => ({ value: r.id, label: r.label }))} change={id => {
              setSimulated({})
              setBindings({ ...bindings, [key]: id })
              setTrace("")
            }} />
        </div>)}
      {Object.entries(manifest.settings).map(([key, spec]) =>
        <div key={key} className="flex flex-col gap-2"><span id={`lab-setting-${key}`}>{spec.label}</span>
          {spec.kind === "icon" ? <IconPicker labelId={`lab-setting-${key}`} value={typeof settings[key] === "string" ? settings[key] as string : null}
            fallback={spec.default} onChange={name => setSettings({ ...settings, [key]: name })}
            onClear={() => { const { [key]: _cleared, ...rest } = settings; setSettings(rest) }} />
            : spec.kind === "toggle" || spec.kind === "background" ? <Choice name={spec.label} options={[{ value:"true", label:"On" },{ value:"false", label:"Off" }]}
            value={String(settings[key] ?? spec.default)} change={v => setSettings({ ...settings, [key]: v === "true" })} />
            : spec.kind === "choice" ? <Choice name={spec.label} options={spec.options.map(o => ({ value: String(o.value), label: o.label }))}
              value={String(settings[key] ?? spec.default)}
              change={v => setSettings({ ...settings, [key]: spec.options.find(o => String(o.value) === v)?.value ?? spec.default })} />
            : <Input aria-label={spec.label} value={String(settings[key] ?? spec.default)}
              {...(spec.kind === "number" ? { type:"number", min:spec.min, max:spec.max, step:spec.step } : {})}
              onChange={e => setSettings({ ...settings, [key]: spec.kind === "number" ? Number(e.target.value) : e.target.value })} />}
        </div>)}
      {(() => {
        // Spacing and type guideline (doc 24): advice only, never a reason to block publishing.
        // A missing preview (doc 30) is advice too: the catalog draws a generated sample instead.
        const hints = [...guidelineHints(manifest).filter(h => h.footprint !== undefined && widgetFootprintCovers(h.footprint, footprint)),
          ...previewHints(manifest).filter(h => h.actual.split(/, | /).includes(footprint))]
        return hints.length > 0 && <section aria-label="Guideline hints" className="space-y-1.5 text-xs text-muted-foreground">
          <h3 className="font-medium text-foreground">Hints</h3>
          {hints.map((h, i) => <p key={i} data-code={h.code}><span className="font-mono">{h.path.replace(/^\/layouts\/\d+/, "")}</span> · {h.hint}</p>)}
        </section>
      })()}
      <Button variant="jade" className="w-full" disabled={!ready} loading={busy} onClick={() => publish()}>Publish to development</Button>
      {page && manifest.presents?.map(({ event }) => <Button key={event} variant="outline" className="w-full" disabled={!ready || busy}
        onClick={() => publish("cover", event)}>{coverStamp === stamp + event ? `Cover for ${event} set` : `Set as cover for ${event}`}</Button>)}
      {error && <p role="alert" className="break-words text-destructive">{error}</p>}
      {published === stamp && <a className="block text-center underline" href={"http://127.0.0.1:46332/?" + options}
        target="_blank" rel="noopener noreferrer">Open Display</a>}
    </aside>
  </div>
}
