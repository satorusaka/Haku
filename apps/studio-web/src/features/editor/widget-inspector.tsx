import { useState } from "react"
import { DisplaySurface, LightWidget } from "@haku/renderer-react"
import type { V1RuntimeWidgetState } from "@haku/contracts"
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { StatusBadge } from "@/shell/status-badge"
import type { DraftWidget, EditorPage, GridPlacement } from "./model"
import { lightFootprint, type Footprint, type Target } from "./placement"

export type BindableLight = { id: string; label: string; availability: string; allowDeviceControl: boolean; capabilities: readonly string[] }

export function widgetName(widget: DraftWidget) {
  return typeof widget.settings.label === "string" && widget.settings.label.trim() ? widget.settings.label : "Light"
}

export function lightPreviewState(widget: DraftWidget, resource?: BindableLight, isOn = false): V1RuntimeWidgetState {
  const ready = resource?.availability === "ready"
  const stale = resource?.availability === "stale"
  return {
    instanceId: widget.id,
    inputs: { light: ready || stale
      ? { availability: ready ? "ready" : "stale", value: { isOn }, receivedAt: "2026-11-26T00:00:00Z" }
      : { availability: "unavailable", value: null, receivedAt: null } },
    availableActions: resource?.allowDeviceControl ? [{ inputKey: "light", action: "setPower" }] : [],
  }
}

const fieldLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

export function WidgetInspector({ widget, page, pages, placement, resources, footprints, selectedCount, onBack, onEdit, onMove, onPlace, onUnplace, onDuplicate, onRemove }: {
  widget: DraftWidget
  page: EditorPage
  pages: EditorPage[]
  placement?: GridPlacement
  resources: readonly BindableLight[]
  footprints: Footprint[]
  selectedCount: number
  onBack: () => void
  onEdit: (widget: DraftWidget) => void
  onMove: (target: Target) => void
  onPlace: (pageId: string, size: Footprint) => void
  onUnplace: () => void
  onDuplicate: () => void
  onRemove: () => void
}) {
  const [isOn, setIsOn] = useState(false)
  const preferred = footprints.find(size => size.cols === 2 && size.rows === 2) ?? footprints[0] ?? lightFootprint
  const resource = resources.find(item => item.id === widget.bindings.light)
  const items = resources.filter(item => item.capabilities.includes("light.power.v1") && item.availability !== "retired")
  const missing = widget.bindings.light && !items.some(item => item.id === widget.bindings.light)
  const options = [{ value: "", label: "Unbound" }, ...(missing ? [{ value: widget.bindings.light!, label: "Rebinding required" }] : []),
    ...items.map(item => ({ value: item.id, label: item.label }))]
  const width = placement?.cols ?? preferred.cols
  const height = placement?.rows ?? preferred.rows
  return <div className="grid gap-5 text-sm">
    <div>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{widgetName(widget)}</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Back to pages" title="Back to pages" onClick={onBack}>
          <StudioIcon icon={ArrowLeft02Icon} />
        </Button>
      </div>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{page.name} · {placement ? `Light ${width}×${height} · col ${placement.col + 1}, row ${placement.row + 1}` : "Unplaced"}</p>
      {selectedCount > 1 && <p className="mt-1 text-xs text-haku-secondary">{selectedCount} widgets selected</p>}
    </div>
    <Field className="items-stretch gap-1">
      <FieldLabel id="editor-resource-label" className={fieldLabel}>Resource</FieldLabel>
      <Select items={options} value={widget.bindings.light ?? ""} onValueChange={value => {
        setIsOn(false)
        onEdit({ ...widget, bindings: { ...widget.bindings, light: value || null } })
      }}>
        <SelectTrigger aria-labelledby="editor-resource-label"><SelectValue placeholder="Choose a light" /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          <SelectItem value="">Unbound</SelectItem>
          {missing && <SelectItem value={widget.bindings.light!} disabled>Rebinding required</SelectItem>}
          {items.map(item => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
        </SelectPopup>
      </Select>
    </Field>
    {resource && <section aria-labelledby="editor-control-label" className="grid justify-items-start gap-1.5">
      <h3 id="editor-control-label" className={fieldLabel}>Control</h3>
      <StatusBadge tone={resource.allowDeviceControl ? "positive" : "neutral"}>
        {resource.allowDeviceControl ? "Enabled" : "Read-only"}
      </StatusBadge>
      <p className="text-haku-secondary">{resource.allowDeviceControl
        ? "Works on this display. The integration allows device control."
        : "Shows state only. The integration doesn’t allow device control."}</p>
    </section>}
    {placement && <div className="grid gap-1">
      <span id="editor-footprint-label" className={fieldLabel}>Footprint</span>
      <SegmentedControl role="group" aria-labelledby="editor-footprint-label" className="w-full flex-wrap">
        {footprints.map(size => {
          const active = size.cols === width && size.rows === height
          return <SegmentedControlItem key={`${size.cols}x${size.rows}`} className="flex-1 font-normal" aria-pressed={active}
            data-pressed={active || undefined} disabled={footprints.length < 2} onClick={() => {
              if (!active) onMove({ pageId: page.id, placement: { ...placement, ...size } })
            }}>{size.cols}×{size.rows}</SegmentedControlItem>
        })}
      </SegmentedControl>
    </div>}
    <div className="grid gap-4 border-t border-haku-divider-subtle pt-4">
      <Field className="items-stretch gap-1"><FieldLabel className={fieldLabel}>Widget label</FieldLabel>
        <Input maxLength={120} defaultValue={widgetName(widget)} key={`${widget.id}-${widget.settings.label}`}
          onBlur={event => {
            const label = event.target.value.trim()
            if (label && label !== widget.settings.label) onEdit({ ...widget, settings: { ...widget.settings, label } })
            else if (!label) event.target.value = widgetName(widget)
          }} />
      </Field>
      <Field className="items-stretch gap-1">
        <FieldLabel id="editor-placement-label" className={fieldLabel}>Place on page</FieldLabel>
        <Select value={null} onValueChange={id => {
          if (id) onPlace(id, { cols: width, rows: height })
        }}>
          <SelectTrigger aria-labelledby="editor-placement-label"><SelectValue placeholder="Choose a page" /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>{pages.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectPopup>
        </Select>
      </Field>
      <Collapsible>
        <CollapsibleTrigger className="cursor-pointer rounded-sm text-haku-secondary hover:text-haku-primary focus-visible:outline-ring">Simulated preview</CollapsibleTrigger>
        <CollapsiblePanel><div className="editor-light-preview mt-3 h-28 w-full">
          <DisplaySurface><LightWidget widget={widget} state={lightPreviewState(widget, resource, isOn)} rows={2}
            onIntent={intent => setIsOn(intent.args.isOn)} /></DisplaySurface>
        </div></CollapsiblePanel>
      </Collapsible>
      <div className="flex flex-wrap gap-2">
        {placement && <Button variant="outline" size="sm" onClick={onUnplace}>Unplace</Button>}
        <Button variant="outline" size="sm" onClick={onDuplicate}>Duplicate</Button>
        <Button variant="destructive-outline" size="sm" onClick={onRemove}>Remove</Button>
      </div>
    </div>
  </div>
}
