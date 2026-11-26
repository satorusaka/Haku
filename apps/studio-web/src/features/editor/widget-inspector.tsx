import { useState } from "react"
import { DisplaySurface, LightWidget } from "@haku/renderer-react"
import type { V1RuntimeWidgetState } from "@haku/contracts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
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

export function WidgetInspector({ widget, page, pages, placement, resources, footprints, onEdit, onMove, onPlace, onUnplace, onDuplicate, onRemove }: {
  widget: DraftWidget
  page: EditorPage
  pages: EditorPage[]
  placement?: GridPlacement
  resources: readonly BindableLight[]
  footprints: Footprint[]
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
  return <div className="grid gap-4 text-sm">
    <div>
      <h2 className="wrap-anywhere text-lg">{widgetName(widget)}</h2>
      <p className="text-xs text-haku-secondary">{page.name} · {placement ? `${width} × ${height} · Column ${placement.col + 1}, row ${placement.row + 1}` : "Unplaced"}</p>
    </div>
    <label className="grid gap-1">Widget label
      <Input maxLength={120} defaultValue={widgetName(widget)} key={`${widget.id}-${widget.settings.label}`}
        onBlur={event => {
          const label = event.target.value.trim()
          if (label && label !== widget.settings.label) onEdit({ ...widget, settings: { ...widget.settings, label } })
          else if (!label) event.target.value = widgetName(widget)
        }} />
    </label>
    <div className="grid gap-1">
      <span id="editor-resource-label">Resource</span>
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
      {resource && <div><StatusBadge tone={resource.allowDeviceControl ? "positive" : "neutral"}>
        {resource.allowDeviceControl ? "Control allowed" : "Read-only"}
      </StatusBadge></div>}
    </div>
    {placement && <div className="grid gap-1">
      <span id="editor-footprint-label">Footprint</span>
      <Select items={footprints.map(size => ({ value: `${size.cols}x${size.rows}`, label: `${size.cols} × ${size.rows}` }))} value={`${width}x${height}`} onValueChange={value => {
        const size = footprints.find(item => `${item.cols}x${item.rows}` === value)
        if (size) onMove({ pageId: page.id, placement: { ...placement, ...size } })
      }}>
        <SelectTrigger aria-labelledby="editor-footprint-label"><SelectValue /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>{footprints.map(size => (
          <SelectItem key={`${size.cols}x${size.rows}`} value={`${size.cols}x${size.rows}`}>{size.cols} × {size.rows}</SelectItem>
        ))}</SelectPopup>
      </Select>
    </div>}
    <div className="grid gap-1">
      <span id="editor-placement-label">Place on page</span>
      <Select value={null} onValueChange={id => {
        if (id) onPlace(id, { cols: width, rows: height })
      }}>
        <SelectTrigger aria-labelledby="editor-placement-label"><SelectValue placeholder="Choose a page" /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>{pages.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectPopup>
      </Select>
    </div>
    <div className="grid gap-2">
      <h3 className="font-medium">Simulated preview</h3>
      <div className="editor-light-preview h-28 w-full">
        <DisplaySurface><LightWidget widget={widget} state={lightPreviewState(widget, resource, isOn)} rows={2}
          onIntent={intent => setIsOn(intent.args.isOn)} /></DisplaySurface>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {placement && <Button variant="outline" size="sm" onClick={onUnplace}>Unplace</Button>}
      <Button variant="outline" size="sm" onClick={onDuplicate}>Duplicate</Button>
      <Button variant="destructive-outline" size="sm" onClick={onRemove}>Remove</Button>
    </div>
  </div>
}
