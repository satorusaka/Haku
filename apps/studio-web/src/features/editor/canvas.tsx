import { ReactFlow, useReactFlow, useViewport, type Node, type NodeProps } from "@xyflow/react"
import { DisplayGrid, DisplaySurface, LightWidget } from "@haku/renderer-react"
import { gridMetrics, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import type { ReactNode } from "react"
import "@xyflow/react/dist/style.css"
import "@haku/renderer-react/style.css"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/shell/status-badge"
import { orderedPages } from "@/features/displays/page-order"
import { PAGE_LABEL_HEIGHT, pageOrigins, type EditorPage } from "./model"
import "./editor.css"

type PageNode = Node<{
  page: EditorPage
  profile: GridProfile
  orientation: Orientation
  index: number
  home: boolean
  selected: boolean
  select: () => void
  actions: ReactNode
}, "page">

function PageFrame({ data }: NodeProps<PageNode>) {
  const { page, profile, orientation } = data
  const { stepX, stepY } = gridMetrics(profile)
  return <div>
    <div className="flex items-center gap-2" style={{ height: PAGE_LABEL_HEIGHT }}>
      <Button className="nodrag min-w-0" variant="ghost" onClick={data.select}>
        <span className="font-mono text-haku-secondary">{String(data.index + 1).padStart(2, "0")}</span>
        <span className="truncate">{page.name}</span>
      </Button>
      {data.home && <StatusBadge tone="positive">Home</StatusBadge>}
      <div className="nodrag ms-auto">{data.actions}</div>
    </div>
    <div className="editor-bezel" data-selected={data.selected}>
      <DisplaySurface><DisplayGrid page={page} layout={page.layouts[orientation]} profile={profile}
        renderWidget={(widget, rows) => <LightWidget widget={widget} rows={rows} />} /></DisplaySurface>
      {data.selected && <div className="editor-grid-guides" aria-hidden style={{
        inset: profile.paddingCssPx, backgroundSize: `${stepX}px ${stepY}px`,
      }} />}
    </div>
  </div>
}

const nodeTypes = { page: PageFrame }
function CanvasDots() {
  const { x, y } = useViewport()
  return <div aria-hidden className="editor-dots" style={{ backgroundPosition: `${x % 16}px ${y % 16}px` }} />
}

export function EditorCanvas({ configuration, orientation, selected, onSelect, actions, hand, toolbar }: {
  configuration: V1Configuration
  orientation: Orientation
  selected: string | undefined
  onSelect: (id?: string) => void
  actions: (page: EditorPage, index: number, total: number) => ReactNode
  hand: boolean
  toolbar: ReactNode
}) {
  const profile = configuration.profiles[orientation]
  const pages = orderedPages(configuration)
  const origins = profile ? pageOrigins(configuration, profile) : new Map()
  const nodes: PageNode[] = profile ? pages.map((page, index) => {
    const point = origins.get(page.id)!
    return {
      id: `page:${page.id}`, type: "page", position: { x: point.x, y: point.y - PAGE_LABEL_HEIGHT },
      width: profile.widthCssPx, height: profile.heightCssPx + PAGE_LABEL_HEIGHT,
      measured: { width: profile.widthCssPx, height: profile.heightCssPx + PAGE_LABEL_HEIGHT },
      draggable: false, selectable: false, style: { pointerEvents: "auto" },
      data: { page, profile, orientation, index, home: page.id === configuration.homePageId,
        selected: page.id === selected, select: () => onSelect(page.id), actions: actions(page, index, pages.length) },
    }
  }) : []
  return <div className="relative min-h-0 flex-1" aria-label="Editor canvas">
    <ReactFlow key={orientation} nodes={nodes} edges={[]} nodeTypes={nodeTypes}
      fitView fitViewOptions={{ padding: "9%", maxZoom: 0.68 }} minZoom={0.15} maxZoom={2}
      nodesConnectable={false} edgesFocusable={false} deleteKeyCode={null}
      panOnScroll panOnDrag={hand ? true : [1]} zoomOnScroll={false} zoomActivationKeyCode={["Meta", "Control"]}
      panActivationKeyCode="Space" onPaneClick={() => onSelect(undefined)} proOptions={{ hideAttribution: true }}>
      <CanvasDots />
    </ReactFlow>
    {toolbar}
  </div>
}

export function EditorZoom() {
  const flow = useReactFlow()
  const { zoom } = useViewport()
  return <div className="flex items-center gap-1 border-s ps-1" aria-label="Canvas zoom">
    <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => void flow.zoomOut()}>−</Button>
    <Button size="sm" variant="ghost" aria-label="Zoom to 100%" onClick={() => void flow.zoomTo(1)}>{Math.round(zoom * 100)}%</Button>
    <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => void flow.zoomIn()}>+</Button>
    <Button size="sm" variant="ghost" onClick={() => void flow.fitView({ padding: "9%", maxZoom: 1 })}>Fit pages</Button>
  </div>
}
