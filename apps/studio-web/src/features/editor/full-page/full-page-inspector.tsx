import { useState, type ReactNode } from "react"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { StatusBadge } from "@/shell/status-badge"
import { InspectorSections } from "../inspector-sections"

/**
 * One inspector for a Full Page (or cover) page and the widget that fills it: the page and its widget are one thing on
 * the canvas, so picking either shows both. `tabs` splits them into Widget and Page instead of one scrolling list.
 */
export function FullPageInspector({ pageName, subtitle, home, widget, page, tabs = false }: {
  pageName: string; subtitle: string; home?: boolean; widget: ReactNode; page: ReactNode; tabs?: boolean
}) {
  const [tab, setTab] = useState<"widget" | "page">("widget")
  const header = <div className="grid gap-3">
    <div>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{pageName}</h2>
        {home && <StatusBadge tone="positive">Home</StatusBadge>}
      </div>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{subtitle}</p>
    </div>
    {tabs && <SegmentedControl role="group" aria-label="Inspector" className="grid w-full grid-cols-2">
      {(["widget", "page"] as const).map(item => <SegmentedControlItem key={item} aria-pressed={tab === item}
        data-pressed={tab === item || undefined} onClick={() => setTab(item)}>{item === "widget" ? "Widget" : "Page"}</SegmentedControlItem>)}
    </SegmentedControl>}
  </div>
  if (tabs) return <InspectorSections>{header}{tab === "widget" ? widget : page}</InspectorSections>
  // One list: what the widget shows first, then how the page looks.
  return <InspectorSections>{header}{widget}{page}</InspectorSections>
}
