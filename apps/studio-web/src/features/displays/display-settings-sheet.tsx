import { useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RequestError } from "@haku/browser"
import {
  Alert02Icon, ColorPickerIcon, ComputerIcon, ContrastIcon, FullScreenIcon, Home01Icon, Layers01Icon, Leaf01Icon, LockPasswordIcon, Moon02Icon, Notification01Icon,
  PaintBoardIcon, ScreenRotationIcon, SquareRoundCornerIcon, Sun03Icon,
} from "@hugeicons/core-free-icons"
import { suggestedReaction, type V1DisplaySettings } from "@haku/contracts"
import { v3EventKindNames as eventKindNames, v3EventKinds } from "@haku/contracts/v3"
import { reactionHint, reactionOptions, type Reaction } from "@/features/editor/full-page/reactions"
import { studioApi, type DisplaySettingsDocument } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { keys, studioHourCycle, useDisplaySettings, useHousehold, useHouseholdFormats } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { SettingsChoiceRow, SettingsLinkRow, SettingsRow, SettingsSection, SettingsSelectRow, SettingsSubRow } from "@/components/haku/settings-card"
import { BackgroundPicker } from "@/features/backgrounds/background-picker"
import { useWidgetCatalog } from "@/features/editor/use-widget-catalog"
import { lastSeenLabel } from "@/lib/display-profile"
import { useIsOwner } from "@/session/session"
import { useMediaQuery } from "@/shell/use-media-query"
import {
  appearanceLabels, currentAppearance, idleChoices, keyColorName, keyColors, screenSaverDelays, screenSaverWidgets, surfaceLabels, todaySchedule,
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
    <SheetPopup side={phone ? "bottom" : "right"} variant={phone ? "default" : "inset"} className={cn("bg-shell", phone ? "max-h-[90dvh]" : "max-w-lg")}>
      <SheetHeader className="pe-14">
        <SheetTitle className="font-normal">Display settings</SheetTitle>
        <SheetDescription className="flex items-center gap-1.5">{displayName} ·
          <span aria-hidden className="size-1.5 rounded-full bg-haku-positive" />
          <span title="Changes reach the display right away, without publishing">Live</span>
        </SheetDescription>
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
  const formats = useHouseholdFormats()
  const today = todaySchedule(document.schedule, new Date(), studioHourCycle(formats))
  const location = household.data?.location

  return <div className="grid gap-6 pb-2 text-sm">
    <p role="status" aria-live="polite" className="sr-only">{save.isPending ? "Saving…" : save.isSuccess ? "Saved." : ""}</p>
    {save.isError && <Alert variant="error">{Object.values(issues)[0] ?? problemMessage(save.error)}</Alert>}

    <SettingsSection title="Appearance">
      <SettingsChoiceRow icon={ContrastIcon} label="Theme" value={settings.appearance.mode} options={appearanceLabels}
        onChange={mode => change({ appearance: { ...settings.appearance, mode } })} />
      {settings.appearance.mode === "automatic" && <>
        {location
          ? <SettingsSubRow label={`Sunrise and sunset in ${location.label}`}>
            {today && <span className="font-mono text-xs text-haku-secondary">{today}</span>}
          </SettingsSubRow>
          : <>
            <SettingsSubRow label="Light from">
              <TimeField label="Light from" value={settings.appearance.lightAt}
                onChange={lightAt => change({ appearance: { ...settings.appearance, lightAt } })} />
            </SettingsSubRow>
            <SettingsSubRow label="Dark from">
              <TimeField label="Dark from" value={settings.appearance.darkAt}
                onChange={darkAt => change({ appearance: { ...settings.appearance, darkAt } })} />
            </SettingsSubRow>
          </>}
        {owner && <SettingsLinkRow label={location ? "Change household location" : "Use sunrise and sunset instead"}
          onClick={() => onDialog("household")} />}
      </>}
      <SettingsChoiceRow icon={Layers01Icon} label="Surface" value={settings.surface} options={surfaceLabels}
        onChange={surface => change({ surface })} />
      <SettingsChoiceRow icon={PaintBoardIcon} label="Widget colour" value={settings.rendering}
        options={{ fullColor: "Full colour", tinted: "Tinted" }} onChange={rendering => change({ rendering })} />
      <SettingsRow icon={ColorPickerIcon} label="Key colour">
        <KeyColor value={settings.keyColor} onChange={keyColor => change({ keyColor })} />
      </SettingsRow>
      <SettingsSelectRow icon={SquareRoundCornerIcon} label="Corners" value={settings.cornerScale}
        items={[0.5, 0.75, 1, 1.25, 1.5].map(value => ({ value, label: value === 1 ? "Standard" : `${value * 100}%` }))}
        onChange={cornerScale => change({ cornerScale })} />
    </SettingsSection>

    <SettingsSection title="Background" caption="Pages without their own">
      <BackgroundPicker variant="settings" value={settings.background} noneLabel="None" keyColor={settings.keyColor}
        appearance={currentAppearance(document)} onChange={background => change({ background })} />
    </SettingsSection>

    <SettingsSection title="Screen">
      <SettingsRow icon={Sun03Icon} label="Brightness" className={sliderRow}>
        <Level label="Brightness" min={30} value={settings.brightness} onCommit={brightness => change({ brightness })} />
      </SettingsRow>
      <SettingsRow icon={Moon02Icon} label="Night dimming" note="Dims and switches to ambient widgets after dark">
        <Switch aria-label="Night dimming" checked={settings.nightDimming.enabled}
          onCheckedChange={enabled => change({ nightDimming: { ...settings.nightDimming, enabled } })} />
      </SettingsRow>
      {settings.nightDimming.enabled && <SettingsSubRow label="Night level" className={sliderRow}>
        <Level label="Night level" min={10} value={settings.nightDimming.level}
          onCommit={level => change({ nightDimming: { ...settings.nightDimming, level } })} />
      </SettingsSubRow>}
      <SettingsChoiceRow icon={ScreenRotationIcon} label="Orientation" value={settings.orientation}
        options={{ auto: "Auto", landscape: "Landscape", portrait: "Portrait" }} onChange={orientation => change({ orientation })} />
      <SettingsRow icon={FullScreenIcon} label="Calibrated size">
        <Tooltip>
          <TooltipTrigger render={<span tabIndex={0} className="font-mono text-xs text-haku-secondary" />}>
            {document.viewport ? `${document.viewport.widthCssPx} × ${document.viewport.heightCssPx}` : "Not reported"}
          </TooltipTrigger>
          <TooltipPopup>{document.viewport
            ? `Reported ${lastSeenLabel(document.viewport.reportedAt)}. Calibrate on the display to change it.`
            : "Calibrate on the display to set it."}</TooltipPopup>
        </Tooltip>
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Behaviour">
      <SettingsSelectRow icon={Home01Icon} label="Return to Home" value={settings.idleReturnSeconds}
        items={idleChoices(settings.idleReturnSeconds)} onChange={idleReturnSeconds => change({ idleReturnSeconds })} />
      {/* HAK-326: per-display Cover, Rotate or Off for each event kind (Extension Runtime doc 11). Unset kinds follow the
          kind's suggestion; only the Owner can turn an alarm off. */}
      {eventKindNames.map(kind => {
        const item = v3EventKinds[kind]
        const role = owner ? "owner" : "editor"
        const options = Object.fromEntries(reactionOptions(item.urgency, role).filter(option => !option.disabled)
          .map(option => [option.value, option.label])) as Record<Reaction, string>
        return <SettingsChoiceRow key={kind} icon={item.urgency === "critical" ? Alert02Icon : Notification01Icon} label={item.title}
          note={reactionHint(item.urgency, role, false)} value={settings.reactions[kind] ?? suggestedReaction({ kind })} options={options}
          onChange={reaction => change({ reactions: { ...settings.reactions, [kind]: reaction } })} />
      })}
      <SettingsRow icon={Leaf01Icon} label="Low power" note="For older tablets">
        <Switch aria-label="Low power" checked={settings.lowPower} onCheckedChange={lowPower => change({ lowPower })} />
      </SettingsRow>
      <SettingsRow icon={ComputerIcon} label="Screen saver" note={savers.length ? undefined : "Needs a Full Page widget without resources, such as Clock"}>
        <Switch aria-label="Screen saver" checked={saver.enabled} disabled={!saver.enabled && !savers.length}
          onCheckedChange={enabled => change({
            screenSaver: { ...saver, enabled, widget: saver.widget ?? (savers[0] ? { definitionId: savers[0].id, settings: {} } : null) },
          })} />
      </SettingsRow>
      {saver.enabled && <>
        <SettingsSelectRow label="Show" value={saver.widget?.definitionId ?? null}
          items={savers.map(entry => ({ value: entry.id, label: entry.title }))}
          onChange={definitionId => change({ screenSaver: { ...saver, widget: { definitionId, settings: {} } } })} />
        <SettingsSelectRow label="After" value={saver.idleMinutes}
          items={screenSaverDelays.map(value => ({ value, label: value === 1 ? "1 minute" : `${value} minutes` }))}
          onChange={idleMinutes => change({ screenSaver: { ...saver, idleMinutes } })} />
      </>}
    </SettingsSection>

    <SettingsSection title="Security">
      {owner ? <SettingsLinkRow icon={LockPasswordIcon} label="Settings PIN" note="Asked on the display"
        value={document.pinSet ? "On" : "Off"} onClick={() => onDialog("pin")} />
        : <SettingsRow icon={LockPasswordIcon} label="Settings PIN" note="Asked on the display">
          <span className="text-haku-secondary">{document.pinSet ? "On" : "Off"}</span>
        </SettingsRow>}
    </SettingsSection>
  </div>
}

// On a phone a slider takes the rest of its row, next to its label, rather than a fixed width that overflows.
const sliderRow = "max-sm:[&>*:last-child]:min-w-0 max-sm:[&>*:last-child]:flex-1 max-sm:[&>*:nth-last-child(2)]:shrink-0"

/** A 5% step slider that saves when released, not on every step. */
function Level({ label, min, value, onCommit }: { label: string; min: number; value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? value
  return <div className="flex w-60 items-center gap-3 max-sm:w-full">
    <Slider getAriaLabel={() => label} min={min} max={100} step={5} value={shown} className="flex-1 max-sm:**:data-[slot=slider-control]:min-w-0"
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
  return <div role="radiogroup" aria-label="Key colour" className="flex flex-wrap items-center justify-end gap-2">
    {keyColors.map(item => <button key={item.hex} type="button" role="radio" aria-checked={value === item.hex} aria-label={item.name}
      title={item.name} className={cn("size-6 rounded-full border border-black/10", value === item.hex && ring)} style={{ backgroundColor: item.hex }}
      onClick={() => { if (value !== item.hex) onChange(item.hex) }} />)}
    <label title={preset ? "Custom colour" : keyColorName(value)} className={cn("relative grid size-6 cursor-pointer place-items-center rounded-full border border-dashed border-haku-secondary text-haku-secondary",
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
  return <Input type="time" aria-label={label} size="sm" className="w-32" value={draft} onChange={event => setDraft(event.target.value)}
    onBlur={() => { if (/^\d{2}:\d{2}$/.test(draft) && draft !== value) onChange(draft); else setDraft(value) }} />
}
