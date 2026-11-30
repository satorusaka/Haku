import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RequestError } from "@haku/browser"
import type { V1DisplaySettings } from "@haku/contracts"
import { studioApi, type DisplaySettingsDocument } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { keys, useDisplaySettings, useHousehold } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BackgroundPicker } from "@/features/backgrounds/background-picker"
import { useWidgetCatalog } from "@/features/editor/use-widget-catalog"
import { lastSeenLabel } from "@/lib/display-profile"
import { useIsOwner } from "@/session/session"
import { useMediaQuery } from "@/shell/use-media-query"
import {
  appearanceLabels, currentAppearance, idleChoices, keyColorName, keyColors, scheduleSource, screenSaverDelays, screenSaverWidgets, surfaceLabels, todaySchedule,
} from "./display-settings"
import { cn } from "@/lib/utils"
import { HouseholdDialog } from "./household-dialog"
import { PinDialog } from "./pin-dialog"

// The display settings sheet (ADR-027 to ADR-030), opened from a display's row menu, its page and the editor's
// Display inspector. Settings save as they change and reach the display over its settings stream, without publishing.

type Change = Partial<V1DisplaySettings>

/** Saves one change at a time on top of the latest settings, and retries once when another save got there first. */
export function useSettingsSaver(displayId: string) {
  const client = useQueryClient()
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const key = keys.settings(displayId)
  const save = useMutation({
    mutationFn: (change: Change) => {
      const run = queue.current.catch(() => undefined).then(async () => {
        const write = async (current: DisplaySettingsDocument) =>
          studioApi.saveDisplaySettings(displayId, current.version, { ...current.settings, ...change })
        const current = client.getQueryData<DisplaySettingsDocument>(key) ?? await studioApi.displaySettings(displayId)
        let saved: DisplaySettingsDocument
        try {
          saved = await write(current)
        } catch (error) {
          if (!(error instanceof RequestError) || error.problem.code !== "SETTINGS_CHANGED") throw error
          saved = await write(await studioApi.displaySettings(displayId))
        }
        // The next queued change builds on this version.
        client.setQueryData(key, saved)
        return saved
      })
      queue.current = run
      return run
    },
    onMutate: change => {
      const previous = client.getQueryData<DisplaySettingsDocument>(key)
      if (previous) client.setQueryData(key, { ...previous, settings: { ...previous.settings, ...change } })
      return { previous }
    },
    onSuccess: saved => client.setQueryData(key, saved),
    onError: () => void client.invalidateQueries({ queryKey: key }),
  })
  return save
}

export function DisplaySettingsSheet({ displayId, displayName, open, onOpenChange }: {
  displayId: string
  displayName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const settings = useDisplaySettings(displayId, open)
  const owner = useIsOwner()
  const household = useHousehold()
  // The PIN and location dialogs sit beside the sheet, not inside it, so they stack above it.
  const [dialog, setDialog] = useState<"pin" | "household" | null>(null)
  return <><Sheet open={open} onOpenChange={onOpenChange}>
    <SheetPopup side={phone ? "bottom" : "right"} variant={phone ? "default" : "inset"} className={phone ? "max-h-[90dvh]" : "max-w-lg"}>
      <SheetHeader className="pe-14">
        <SheetTitle className="font-normal">Display settings</SheetTitle>
        <SheetDescription>{displayName} · Changes reach the display right away. They don’t need publishing.</SheetDescription>
      </SheetHeader>
      <SheetPanel>
        {settings.isPending ? <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading settings…</p>
          : settings.isError ? <div className="grid justify-items-start gap-3">
            <Alert variant="error">{problemMessage(settings.error)}</Alert>
            <Button variant="outline" onClick={() => void settings.refetch()}>Try again</Button>
          </div>
          : <SettingsForm displayId={displayId} document={settings.data} onDialog={setDialog} />}
      </SheetPanel>
    </SheetPopup>
  </Sheet>
  {owner && <PinDialog displayId={displayId} pinSet={settings.data?.pinSet ?? false} open={dialog === "pin"}
    onOpenChange={next => setDialog(next ? "pin" : null)} />}
  {owner && <HouseholdDialog household={household.data} open={dialog === "household"} onOpenChange={next => setDialog(next ? "household" : null)} />}
  </>
}

function SettingsForm({ displayId, document, onDialog }: {
  displayId: string; document: DisplaySettingsDocument; onDialog: (dialog: "pin" | "household") => void
}) {
  const owner = useIsOwner()
  const household = useHousehold()
  const save = useSettingsSaver(displayId)
  const { catalog } = useWidgetCatalog()
  const settings = document.settings
  const change = (value: Change) => save.mutate(value)
  const issues = fieldIssues(save.error)
  const savers = screenSaverWidgets(catalog)
  const saver = settings.screenSaver
  const today = todaySchedule(document.schedule)

  return <div className="grid gap-7 pb-2 text-sm">
    <p role="status" aria-live="polite" className="sr-only">{save.isPending ? "Saving…" : save.isSuccess ? "Saved." : ""}</p>
    {save.isError && <Alert variant="error">{Object.values(issues)[0] ?? problemMessage(save.error)}</Alert>}

    <Group title="Appearance">
      <Row label="Appearance" stacked>
        <Choice label="Appearance" value={settings.appearance.mode} options={appearanceLabels}
          onChange={mode => change({ appearance: { ...settings.appearance, mode } })} />
      </Row>
      {settings.appearance.mode === "automatic" && <div className="grid gap-3 rounded-lg bg-muted/60 p-3">
        <p className="text-haku-secondary">{scheduleSource(household.data)}{today && <> Today: <span className="font-mono text-xs">{today}</span>.</>}</p>
        {!household.data?.location && <div className="grid grid-cols-2 gap-3">
          <TimeField label="Light from" value={settings.appearance.lightAt}
            onChange={lightAt => change({ appearance: { ...settings.appearance, lightAt } })} />
          <TimeField label="Dark from" value={settings.appearance.darkAt}
            onChange={darkAt => change({ appearance: { ...settings.appearance, darkAt } })} />
        </div>}
        {owner && <Button variant="outline" size="sm" className="justify-self-start" onClick={() => onDialog("household")}>
          {household.data?.location ? "Change household location…" : "Set household location…"}
        </Button>}
      </div>}
      <Row label="Surface"><Choice label="Surface" value={settings.surface} options={surfaceLabels} onChange={surface => change({ surface })} /></Row>
      <Row label="Widget colour">
        <Choice label="Widget colour" value={settings.rendering} options={{ fullColor: "Full colour", tinted: "Tinted" }}
          onChange={rendering => change({ rendering })} />
      </Row>
      <Row label="Key colour" stacked note={`${keyColorName(settings.keyColor)} · Lit numerals, meters and accents use this colour.`}>
        <KeyColor value={settings.keyColor} onChange={keyColor => change({ keyColor })} />
      </Row>
      <Row label="Corners">
        <SelectRow label="Corners" value={settings.cornerScale} onChange={cornerScale => change({ cornerScale })}
          options={[0.5, 0.75, 1, 1.25, 1.5].map(value => ({ value, label: value === 1 ? "Standard" : `${value * 100}%` }))} />
      </Row>
      <div className="grid gap-2 py-1.5">
        <BackgroundPicker value={settings.background} noneLabel="None" keyColor={settings.keyColor} appearance={currentAppearance(document)}
          onChange={background => change({ background })} />
        <p className="text-xs text-haku-secondary">Shows behind pages that don’t choose their own.</p>
      </div>
    </Group>

    <Group title="Screen">
      <Row label="Brightness" stacked>
        <Level label="Brightness" min={30} value={settings.brightness} onCommit={brightness => change({ brightness })} />
      </Row>
      <Row label="Night dimming" note="Dims the screen and shows widgets in their ambient style while it’s dark.">
        <Switch aria-label="Night dimming" checked={settings.nightDimming.enabled}
          onCheckedChange={enabled => change({ nightDimming: { ...settings.nightDimming, enabled } })} />
      </Row>
      {settings.nightDimming.enabled && <Row label="Night level" stacked>
        <Level label="Night level" min={10} value={settings.nightDimming.level}
          onCommit={level => change({ nightDimming: { ...settings.nightDimming, level } })} />
      </Row>}
      <Row label="Orientation">
        <Choice label="Orientation" value={settings.orientation} options={{ auto: "Auto", landscape: "Landscape", portrait: "Portrait" }}
          onChange={orientation => change({ orientation })} />
      </Row>
      <Row label="Screen" note="Calibrate from the display’s own settings page to change it.">
        <span className="text-end font-mono text-xs text-haku-secondary">{document.viewport
          ? `${document.viewport.widthCssPx} × ${document.viewport.heightCssPx} · ${lastSeenLabel(document.viewport.reportedAt)}`
          : "Not reported yet"}</span>
      </Row>
    </Group>

    <Group title="Behaviour">
      <Row label="Smart rotate" note="Shows the page with the Media or Calendar widget while something plays or an event starts, then goes back.">
        <Switch aria-label="Smart rotate" checked={settings.smartRotate} onCheckedChange={smartRotate => change({ smartRotate })} />
      </Row>
      <Row label="Return to Home">
        <SelectRow label="Return to Home" value={settings.idleReturnSeconds} options={idleChoices(settings.idleReturnSeconds)}
          onChange={idleReturnSeconds => change({ idleReturnSeconds })} />
      </Row>
      <Row label="Low power" note="Still backgrounds, smaller images and no motion. For older tablets.">
        <Switch aria-label="Low power" checked={settings.lowPower} onCheckedChange={lowPower => change({ lowPower })} />
      </Row>
      <Row label="Screen saver" note={savers.length ? undefined : "Install a Full Page widget that needs no resources, such as Clock."}>
        <Switch aria-label="Screen saver" checked={saver.enabled} disabled={!saver.enabled && !savers.length}
          onCheckedChange={enabled => change({
            screenSaver: { ...saver, enabled, widget: saver.widget ?? (savers[0] ? { definitionId: savers[0].id, settings: {} } : null) },
          })} />
      </Row>
      {saver.enabled && <>
        <Row label="Show">
          <SelectRow label="Screen saver widget" value={saver.widget?.definitionId ?? null}
            options={savers.map(entry => ({ value: entry.id, label: entry.title }))}
            onChange={definitionId => change({ screenSaver: { ...saver, widget: { definitionId, settings: {} } } })} />
        </Row>
        <Row label="After">
          <SelectRow label="Screen saver delay" value={saver.idleMinutes}
            options={screenSaverDelays.map(value => ({ value, label: value === 1 ? "1 minute" : `${value} minutes` }))}
            onChange={idleMinutes => change({ screenSaver: { ...saver, idleMinutes } })} />
        </Row>
      </>}
    </Group>

    <Group title="Security">
      <Row label="Settings PIN" note="Asked for on the display before its settings open.">
        {owner ? <Button variant="outline" size="sm" onClick={() => onDialog("pin")}>{document.pinSet ? "Change PIN…" : "Set PIN…"}</Button>
          : <span className="text-haku-secondary">{document.pinSet ? "On" : "Off"}</span>}
      </Row>
    </Group>

  </div>
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="grid gap-1">
    <h3 className="mb-1 font-mono text-xs tracking-wider text-haku-tertiary uppercase">{title}</h3>
    {children}
  </section>
}

function Row({ label, note, stacked, children }: { label: string; note?: string; stacked?: boolean; children: ReactNode }) {
  return <div className={stacked ? "grid gap-2 py-1.5" : "flex min-h-11 items-center justify-between gap-4 py-1.5"}>
    <div className="min-w-0">
      <p>{label}</p>
      {note && <p className="mt-0.5 text-xs text-haku-secondary">{note}</p>}
    </div>
    <div className={stacked ? undefined : "shrink-0"}>{children}</div>
  </div>
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string>; onChange: (value: T) => void
}) {
  return <ToggleGroup aria-label={label} variant="outline" size="sm" value={[value]}
    onValueChange={next => { const picked = next.at(-1) as T | undefined; if (picked && picked !== value) onChange(picked) }}>
    {(Object.entries(options) as [T, string][]).map(([key, text]) => <ToggleGroupItem key={key} value={key}>{text}</ToggleGroupItem>)}
  </ToggleGroup>
}

function SelectRow<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (value: T) => void
}) {
  return <Select items={options as { value: T; label: string }[]} value={value} onValueChange={next => { if (next !== null && next !== value) onChange(next as T) }}>
    <SelectTrigger aria-label={label} size="sm" className="min-w-40"><SelectValue placeholder="Choose" /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false}>{options.map(option =>
      <SelectItem key={String(option.value)} value={option.value}>{option.label}</SelectItem>)}</SelectPopup>
  </Select>
}

/** A 5% step slider that saves when released, not on every step. */
function Level({ label, min, value, onCommit }: { label: string; min: number; value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  return <div className="flex items-center gap-3">
    <Slider getAriaLabel={() => label} min={min} max={100} step={5} value={shown} className="flex-1"
      onValueChange={next => setDraft(Array.isArray(next) ? next[0]! : next)}
      onValueCommitted={next => { const level = Array.isArray(next) ? next[0]! : next; setDraft(null); if (level !== value) onCommit(level) }} />
    <span className="w-10 text-end font-mono text-xs tabular-nums">{shown}%</span>
  </div>
}

/** The key colour presets from Haku Flows, then a custom colour that saves once the picker settles. */
function KeyColor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [custom, setCustom] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const preset = keyColors.some(item => item.hex === value)
  const ring = "ring-2 ring-foreground ring-offset-2 ring-offset-popover"
  return <div role="radiogroup" aria-label="Key colour" className="flex flex-wrap items-center gap-2.5">
    {keyColors.map(item => <button key={item.hex} type="button" role="radio" aria-checked={value === item.hex} aria-label={item.name}
      className={cn("size-8 rounded-full border border-black/10", value === item.hex && ring)} style={{ backgroundColor: item.hex }}
      onClick={() => { if (value !== item.hex) onChange(item.hex) }} />)}
    <label className={cn("relative grid size-8 cursor-pointer place-items-center rounded-full border border-dashed border-haku-secondary text-haku-secondary",
      !preset && ring)} style={preset ? undefined : { backgroundColor: custom ?? value, borderStyle: "solid" }}>
      {preset && <span aria-hidden>+</span>}
      <input type="color" aria-label="Custom key colour" className="absolute inset-0 size-full cursor-pointer opacity-0" value={custom ?? value}
        onChange={event => {
          const next = event.target.value.toLowerCase()
          setCustom(next)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => { setCustom(null); if (next !== value) onChange(next) }, 400)
        }} />
    </label>
  </div>
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  return <label className="grid gap-1 text-xs text-haku-secondary">{label}
    <Input type="time" value={draft} onChange={event => setDraft(event.target.value)}
      onBlur={() => { if (/^\d{2}:\d{2}$/.test(draft) && draft !== value) onChange(draft); else setDraft(value) }} />
  </label>
}
