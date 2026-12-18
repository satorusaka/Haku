import type { ReactNode } from "react"
import { StatusBadge } from "@/shell/status-badge"
import { InspectorSections } from "../inspector-sections"

/**
 * One inspector for a Full Page (or cover) page and the widget that fills it: the two are one thing on the canvas, so
 * picking either shows both, what the widget shows first and then how the page looks.
 */
export function FullPageInspector({ pageName, subtitle, home, widget, page }: {
  pageName: string; subtitle: string; home?: boolean; /** The widget's own fields; left out when it has none, so no empty section shows. */
  widget: ReactNode; page: ReactNode
}) {
  return <InspectorSections>
    <div>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 wrap-anywhere text-xl font-normal">{pageName}</h2>
        {home && <StatusBadge tone="positive">Home</StatusBadge>}
      </div>
      <p className="mt-1 wrap-anywhere font-mono text-xs text-haku-secondary">{subtitle}</p>
    </div>
    {widget}
    {page}
  </InspectorSections>
}
