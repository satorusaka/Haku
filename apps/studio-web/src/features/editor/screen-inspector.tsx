import { useState, type FormEvent } from "react"
import { availableZooms, displayZooms, pageZoomAvailable, setPageZoom, type DisplayZoom, type Orientation, type V1Configuration } from "@haku/contracts"
import { Alert } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { addOrientation, changeScreen, firstScreen, orientScreen, placementsIn, removeOrientation, presetFor, screenPresets, unplacedSummary, type Screen, type ScreenChange } from "./screen"

// The Display inspector's Screen rows (ADR-028): the screen size and zoom are part of the draft, so a change shows on
// the display after publishing. A change that moves placements to Unplaced asks first.

const zoomLabel = (zoom: DisplayZoom) => `${zoom}%`

export function ScreenControls({ configuration, orientation, reportedScreen, readOnly, labelClassName, onChange }: {
  configuration: V1Configuration
  orientation: Orientation
  /** The size the paired display last reported, for "Use this display's screen". */
  reportedScreen?: Screen | null
  readOnly: boolean
  labelClassName: string
  onChange: (configuration: V1Configuration) => void
}) {
  const profile = configuration.profiles[orientation] ?? configuration.profiles[configuration.defaultOrientation]
  const [pending, setPending] = useState<ScreenChange | null>(null)
  const [custom, setCustom] = useState<{ width: string; height: string; error?: string } | null>(null)
  if (!profile) return null
  const zoom = profile.zoom ?? 100
  const screen = { widthCssPx: profile.widthCssPx, heightCssPx: profile.heightCssPx }
  const reported = reportedScreen ? orientScreen(reportedScreen, "landscape") : null
  const current = reported && sameScreen(reported, orientScreen(screen, "landscape")) ? "reported" : presetFor(screen)
  const zooms = availableZooms(screen)

  /** Applies at once when every placement fits, otherwise asks. Returns an error when no grid fits. */
  function apply(next: Screen, nextZoom: DisplayZoom) {
    const change = changeScreen(configuration, next, nextZoom)
    if (!change) return "That size has no grid at this zoom. Try another zoom."
    if (unplacedSummary(change.unplaced)) setPending(change)
    else onChange(change.configuration)
    return null
  }

  function choose(value: string | null) {
    if (value === "custom") { setCustom({ width: String(screen.widthCssPx), height: String(screen.heightCssPx) }); return }
    const next = value === "reported" ? reported : screenPresets.find(preset => preset.id === value)
    if (!next) return
    const nextZoom = availableZooms(next).includes(zoom) ? zoom : 100
    apply({ widthCssPx: next.widthCssPx, heightCssPx: next.heightCssPx }, nextZoom)
  }

  function saveCustom(event: FormEvent) {
    event.preventDefault()
    if (!custom) return
    const width = Number(custom.width)
    const height = Number(custom.height)
    if (![width, height].every(value => Number.isInteger(value) && value >= 100 && value <= 4096)) {
      setCustom({ ...custom, error: "Use whole numbers from 100 to 4096." })
      return
    }
    const error = apply({ widthCssPx: width, heightCssPx: height }, availableZooms({ widthCssPx: width, heightCssPx: height }).includes(zoom) ? zoom : 100)
    if (error) setCustom({ ...custom, error })
    else setCustom(null)
  }

  const sizes = [
    ...(reported ? [{ value: "reported", label: `This display · ${reported.widthCssPx} × ${reported.heightCssPx}` }] : []),
    ...screenPresets.map(preset => ({ value: preset.id, label: preset.label })),
    { value: "custom", label: current === "custom" ? `Custom · ${orientScreen(screen, "landscape").widthCssPx} × ${orientScreen(screen, "landscape").heightCssPx}` : "Custom…" },
  ]
  return <>
    <Field className="items-stretch gap-1.5">
      <FieldLabel id="editor-screen-size" className={labelClassName}>Size</FieldLabel>
      <Select items={sizes} value={current} disabled={readOnly} onValueChange={choose}>
        <SelectTrigger aria-labelledby="editor-screen-size"><SelectValue /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>{sizes.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
      </Select>
    </Field>
    <Field className="items-stretch gap-1.5">
      <FieldLabel id="editor-screen-zoom" className={labelClassName}>Zoom</FieldLabel>
      <Select items={zooms.map(item => ({ value: item, label: zoomLabel(item) }))} value={zoom} disabled={readOnly}
        onValueChange={value => { if (value !== null && value !== zoom) apply(screen, value) }}>
        <SelectTrigger aria-labelledby="editor-screen-zoom"><SelectValue /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>{zooms.map(item => <SelectItem key={item} value={item}>{zoomLabel(item)}</SelectItem>)}</SelectPopup>
      </Select>
      <FieldDescription>Larger zoom makes fewer, bigger cells. Grid spacing stays 12 and 8 px.</FieldDescription>
    </Field>

    <AlertDialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null) }}>
      {pending && <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Change the screen?</AlertDialogTitle>
          <AlertDialogDescription>
            The grid becomes {gridLine(pending)}. {unplacedSummary(pending.unplaced)}. Unplaced widgets stay on their pages, so you can
            place them again before publishing.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="jade" onClick={() => { onChange(pending.configuration); setPending(null) }}>Change screen</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>}
    </AlertDialog>

    <Dialog open={custom !== null} onOpenChange={open => { if (!open) setCustom(null) }}>
      {custom && <DialogPopup showCloseButton={false}>
        <form onSubmit={saveCustom}>
          <DialogHeader>
            <DialogTitle>Custom screen size</DialogTitle>
            <DialogDescription>The display's size in CSS pixels, in landscape. Portrait turns it on its side.</DialogDescription>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Width</FieldLabel>
                <Input inputMode="numeric" required value={custom.width} onChange={event => setCustom({ ...custom, width: event.target.value, error: undefined })} />
              </Field>
              <Field>
                <FieldLabel>Height</FieldLabel>
                <Input inputMode="numeric" required value={custom.height} onChange={event => setCustom({ ...custom, height: event.target.value, error: undefined })} />
              </Field>
            </div>
            {custom.error && <Alert variant="error">{custom.error}</Alert>}
          </DialogHeader>
          <DialogFooter><DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
            <Button type="submit" variant="jade">Use this size</Button>
          </DialogFooter>
        </form>
      </DialogPopup>}
    </Dialog>
  </>
}

const sameScreen = (a: Screen, b: Screen) => a.widthCssPx === b.widthCssPx && a.heightCssPx === b.heightCssPx

function gridLine(change: ScreenChange) {
  return (["landscape", "portrait"] as const).flatMap(item => {
    const grid = change.grids[item]
    return grid ? [`${grid.cols} × ${grid.rows} in ${item}`] : []
  }).join(" and ")
}

/**
 * Shown in place of the canvas while a display has no screen size (ADR-028). Calibrating the display on first pairing
 * sets it; a size can also be chosen here to lay out pages before the display is set up.
 */
export function ScreenNeeded({ configuration, reportedScreen, readOnly, onChange }: {
  configuration: V1Configuration
  reportedScreen?: Screen | null
  readOnly: boolean
  onChange: (configuration: V1Configuration) => void
}) {
  const sizes = [
    ...(reportedScreen ? [{ value: "reported", label: `This display · ${reportedScreen.widthCssPx} × ${reportedScreen.heightCssPx}`, screen: reportedScreen }] : []),
    ...screenPresets.map(preset => ({ value: preset.id, label: preset.label, screen: preset as Screen })),
    ...screenPresets.map(preset => ({ value: preset.id + "-portrait", label: `${preset.label} · portrait`, screen: orientScreen(preset, "portrait") })),
  ]
  return <div className="grid h-full place-items-center p-8">
    <div role="status" className="grid max-w-md gap-3 rounded-2xl border border-haku-divider bg-haku-raised p-6">
      <p className={"font-mono text-xs tracking-wider text-haku-secondary uppercase"}>Screen size</p>
      <h2 className="text-xl font-normal">Pair the display to measure its screen</h2>
      <p className="text-sm text-haku-secondary">When you pair it, the display shows its edges and grid. Confirm there, and pages here are laid out
        for exactly that screen. This page updates on its own.</p>
      {!readOnly && <Field className="items-stretch gap-1.5 pt-2">
        <FieldLabel id="editor-first-screen" className="text-sm text-haku-secondary">Or choose a size now</FieldLabel>
        <Select items={sizes.map(({ value, label }) => ({ value, label }))} value={null}
          onValueChange={value => { const picked = sizes.find(item => item.value === value); const next = picked && firstScreen(configuration, picked.screen); if (next) onChange(next) }}>
          <SelectTrigger aria-labelledby="editor-first-screen"><SelectValue placeholder="Choose a size…" /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>{sizes.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
        </Select>
        <FieldDescription>You can calibrate the display later from its settings page.</FieldDescription>
      </Field>}
    </div>
  </div>
}

/**
 * A page's own zoom (ADR-028): its grid is generated from the display's screen at that zoom, so a page can have bigger
 * or smaller cells than the rest. "Display" follows the display's zoom. A change that unplaces widgets asks first.
 */
export function PageZoomControl({ configuration, pageId, readOnly, labelClassName, onChange, fullPage = false }: {
  /** A Full Page has no cells: its zoom sizes the widget's type and layout instead. */
  fullPage?: boolean
  configuration: V1Configuration
  pageId: string
  readOnly: boolean
  labelClassName: string
  onChange: (configuration: V1Configuration) => void
}) {
  const [pending, setPending] = useState<ReturnType<typeof setPageZoom> | null>(null)
  const page = configuration.pages.find(item => item.id === pageId)
  const display = configuration.profiles[configuration.defaultOrientation]
  if (!page || !display) return null
  const displayZoom = display.zoom ?? 100
  // The display's own zoom is the Display choice, so it isn't listed twice.
  const zooms = displayZooms.filter(zoom => zoom !== displayZoom && pageZoomAvailable(configuration, zoom))
  const items = [{ value: "display", label: `Display · ${zoomLabel(displayZoom)}` },
    ...zooms.map(zoom => ({ value: String(zoom), label: zoomLabel(zoom) }))]
  const current = page.zoom === undefined ? "display" : String(page.zoom)
  function choose(value: string | null) {
    if (value === null || value === current) return
    const result = setPageZoom(configuration, pageId, value === "display" ? undefined : Number(value) as DisplayZoom)
    if (!result.changed) return
    if (unplacedSummary(result.unplaced)) setPending(result)
    else onChange(result.configuration)
  }
  return <Field className="items-stretch gap-1.5">
    <FieldLabel id="editor-page-zoom" className={labelClassName}>Zoom</FieldLabel>
    <Select items={items} value={current} disabled={readOnly} onValueChange={choose}>
      <SelectTrigger aria-labelledby="editor-page-zoom"><SelectValue /></SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
    </Select>
    <FieldDescription>Overrides the display's zoom on this page only. {fullPage ? "Larger zoom makes the page's text and layout bigger." : "Larger zoom makes fewer, bigger cells."}</FieldDescription>
    <AlertDialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null) }}>
      {pending && <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Change this page's zoom?</AlertDialogTitle>
          <AlertDialogDescription>
            {unplacedSummary(pending.unplaced)}. Unplaced widgets stay with the display, so you can place them again before publishing.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="jade" onClick={() => { onChange(pending.configuration); setPending(null) }}>Change zoom</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>}
    </AlertDialog>
  </Field>
}

const layoutNames = { landscape: "Landscape", portrait: "Portrait" } as const

/**
 * The display's layouts, one per orientation. Most screens need one; a second is for a screen that rotates, like a
 * tablet. Removing a layout asks first, since every page loses its placements in it.
 */
export function LayoutsControl({ configuration, readOnly, labelClassName, onChange }: {
  configuration: V1Configuration
  readOnly: boolean
  labelClassName: string
  onChange: (configuration: V1Configuration) => void
}) {
  const [removing, setRemoving] = useState<Orientation | null>(null)
  const enabled = (["landscape", "portrait"] as const).filter(item => configuration.profiles[item])
  const missing = (["landscape", "portrait"] as const).find(item => !configuration.profiles[item])
  const added = missing ? addOrientation(configuration, missing) : null
  const lost = removing ? placementsIn(configuration, removing) : 0
  const keeps = removing === "landscape" ? "portrait" : "landscape"
  return <Field className="items-stretch gap-1.5">
    <FieldLabel id="editor-screen-layouts" className={labelClassName}>Layouts</FieldLabel>
    <ul aria-labelledby="editor-screen-layouts" className="divide-y divide-haku-divider-subtle rounded-lg border border-haku-divider">
      {enabled.map(item => {
        const grid = configuration.profiles[item]!
        return <li key={item} className="flex min-h-11 items-center gap-2 ps-3 pe-1.5">
          <span className="text-sm">{layoutNames[item]}</span>
          <span className="font-mono text-xs whitespace-nowrap text-haku-secondary">{grid.cols} × {grid.rows}</span>
          {item === configuration.defaultOrientation && enabled.length > 1 &&
            <span className="rounded-full border border-haku-divider px-1.5 py-px font-mono text-[10px] tracking-wide text-haku-secondary uppercase">Default</span>}
          {enabled.length > 1 && !readOnly &&
            <Button variant="ghost" size="sm" className="ms-auto text-haku-secondary" onClick={() => setRemoving(item)}
              aria-label={`Remove ${layoutNames[item].toLowerCase()} layout`}>Remove</Button>}
        </li>
      })}
      {missing && added && !readOnly && <li className="flex min-h-11 items-center ps-1.5 pe-1.5">
        <Button variant="ghost" size="sm" className="text-haku-secondary" onClick={() => onChange(added)}>
          + Add {layoutNames[missing].toLowerCase()} layout</Button>
      </li>}
    </ul>
    <FieldDescription>{enabled.length > 1
      ? "The display shows the layout that matches its screen. Keep two only for a screen that rotates."
      : "Add a second layout only for a screen that rotates, like a tablet."}</FieldDescription>

    <AlertDialog open={removing !== null} onOpenChange={open => { if (!open) setRemoving(null) }}>
      {removing && <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove the {removing} layout?</AlertDialogTitle>
          <AlertDialogDescription>
            {lost > 0 ? `Every page loses its ${removing} arrangement (${lost} ${lost === 1 ? "placement" : "placements"}). ` : ""}
            Widgets stay on their pages in {keeps}{removing === configuration.defaultOrientation ? `, which becomes the default` : ""}.
            The display changes after you publish.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button variant="destructive" onClick={() => { const next = removeOrientation(configuration, removing); if (next) onChange(next); setRemoving(null) }}>
            Remove {removing} layout</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>}
    </AlertDialog>
  </Field>
}
