import { ReactFlow, useReactFlow, useViewport, type Node, type NodeProps, type NodeChangeset, type OnNodeDrag } from "@xyflow/react"
import { DisplayGrid, DisplaySurface, LightWidget } from "@haku/renderer-react"
import { gridRect, gridMetrics, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react"
import { Add01Icon } from "@hugeicons/core-free-icons"
import "@xyflow/react/dist/style.css"
import "@haku/renderer-react/style.css"
import { Button } from "@/components/ui/button"
import { StudioIcon } from "@/components/haku/icon"
import { StatusBadge } from "@/shell/status-badge"
import { orderedPages } from "@/features/displays/page-order"
import { PAGE_LABEL_HEIGHT, pageOrigins, type DraftWidget, type EditorPage, type ParkedPosition, type Point } from "./model"
import { defaultParking, findPlacement, findWidget, lightFootprint, placementIssue, type Footprint, type WidgetMove } from "./placement"
import { lightPreviewState, widgetName, type BindableLight } from "./widget-inspector"
import "./editor.css"

type PageNode = Node<{
  page: EditorPage
  profile: GridProfile
  index: number
  home: boolean
  selected: boolean
  showGrid: boolean
  select: () => void
  empty: boolean
  addWidget?: () => void
  actions: ReactNode
}, "page">

function PageFrame({ data }: NodeProps<PageNode>) {
  const { page, profile } = data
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
      <DisplaySurface><DisplayGrid page={page} layout={undefined} profile={profile}
        renderWidget={(widget, rows) => <LightWidget widget={widget} rows={rows} />} /></DisplaySurface>
      {data.showGrid && <div className="editor-grid-guides" aria-hidden style={{
        inset: profile.paddingCssPx, backgroundSize: `${stepX}px ${stepY}px`,
      }} />}
      {data.empty && <div className="pointer-events-none absolute inset-0 grid place-content-center gap-2 text-center text-white [text-shadow:0_1px_4px_#000]">
        <p className="text-2xl font-medium">Empty page</p>
        {data.addWidget && <p className="text-lg text-white/70">Drag a widget here, or add one.</p>}
        {data.addWidget && <Button variant="outline" size="lg" className="nodrag nopan pointer-events-auto mx-auto mt-2 min-h-12 text-lg [text-shadow:none]"
          aria-label={`Add widget to ${page.name}`} onClick={data.addWidget}><StudioIcon icon={Add01Icon} />Add widget</Button>}
      </div>}
    </div>
  </div>
}

type WidgetNode = Node<{
  widget: DraftWidget; rows: number; supported?: boolean; parked?: boolean; ghost?: boolean; resource?: BindableLight
  resize?: { size: Footprint; options: Footprint[]; stepX: number; stepY: number; preview: (size?: Footprint, commit?: boolean) => void }
}, "widget">
type DropNode = Node<{ invalid: boolean; label?: string; issue?: string }, "drop">
type EditorNode = PageNode | WidgetNode | DropNode

function WidgetFrame({ data, selected }: NodeProps<WidgetNode>) {
  const start = useRef<Point | null>(null)
  const { zoom } = useViewport()
  const resize = data.resize

  function resizeAt(event: PointerEvent<HTMLElement>, commit?: boolean) {
    if (!start.current || !resize) return
    const cols = resize.size.cols + (event.clientX - start.current.x) / (resize.stepX * zoom)
    const rows = resize.size.rows + (event.clientY - start.current.y) / (resize.stepY * zoom)
    const distance = (size: Footprint) => Math.hypot(size.cols - cols, size.rows - rows)
    const closest = resize.options.reduce((best, option) => distance(option) < distance(best) ? option : best, resize.size)
    resize.preview(closest, commit)
    if (commit) start.current = null
  }

  return <div className="editor-widget" data-selected={selected} data-ghost={data.ghost}>
    <DisplaySurface>{data.supported ? <LightWidget widget={data.widget} rows={data.rows}
      state={lightPreviewState(data.widget, data.resource)} /> : <div className="editor-unsupported">{widgetName(data.widget)}</div>}</DisplaySurface>
    {resize && !data.ghost && <button type="button" className="editor-resize nodrag nopan" aria-label="Resize widget"
      onPointerDown={event => {
        event.stopPropagation()
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerMove={event => resizeAt(event)}
      onPointerUp={event => resizeAt(event, true)}
      onLostPointerCapture={() => { start.current = null; resize.preview() }}
      onKeyDown={event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        event.stopPropagation()
        const current = resize.options.findIndex(size => size.cols === resize.size.cols && size.rows === resize.size.rows)
        const next = resize.options[current + (event.key === "ArrowRight" ? 1 : -1)]
        if (next) resize.preview(next, true)
      }} />}
    {data.parked && !data.ghost && <span className="absolute top-full left-0 mt-1">
      <StatusBadge tone="warning">Unplaced</StatusBadge>
    </span>}
  </div>
}

function DropFrame({ data }: NodeProps<DropNode>) {
  return <div className="editor-drop size-full" data-invalid={data.invalid}>
    {data.label && <div className="absolute top-full mt-2 w-max max-w-[28rem] wrap-anywhere rounded-md border bg-popover px-3 py-1.5 text-lg font-medium shadow-md"
      role="status">
      {data.label}
      {data.issue && <p className="text-destructive">{data.issue}</p>}
    </div>}
  </div>
}

const nodeTypes = { page: PageFrame, widget: WidgetFrame, drop: DropFrame }

function CanvasDots() {
  const { x, y } = useViewport()
  return <div aria-hidden className="editor-dots" style={{ backgroundPosition: `${x % 16}px ${y % 16}px` }} />
}

export function EditorCanvas({ configuration, orientation, selected, focusPage, onSelect, onAddWidget, actions, hand, toolbar,
  selectedWidgets, onSelectWidgets, onMoveWidgets, parking, resources, footprints, lightId, readOnly = false }: {
  configuration: V1Configuration
  orientation: Orientation
  selected: string | undefined
  focusPage?: { id: string }
  onSelect: (id?: string) => void
  onAddWidget?: (id: string) => void
  actions: (page: EditorPage, index: number, total: number) => ReactNode
  hand: boolean
  toolbar: ReactNode
  selectedWidgets: string[]
  onSelectWidgets: (ids: string[]) => void
  onMoveWidgets: (moves: WidgetMove[]) => void
  parking: ParkedPosition[]
  resources: readonly BindableLight[]
  footprints: Footprint[]
  lightId?: string
  readOnly?: boolean
}) {
  const flow = useReactFlow<EditorNode>()
  const canvas = useRef<HTMLDivElement>(null)
  const dragOrigin = useRef<{ pointer: Point; nodes: Map<string, Point> } | null>(null)
  const [transient, setTransient] = useState<Record<string, Point>>({})
  const [preview, setPreview] = useState<WidgetMove[]>([])
  const profile = configuration.profiles[orientation]
  const pages = orderedPages(configuration)
  const origins = profile ? pageOrigins(configuration, profile) : new Map<string, Point>()
  const activeTarget = preview[0]?.target
  const activePage = activeTarget && "pageId" in activeTarget ? activeTarget.pageId : selected
  const problem = preview.length ? placementIssue(configuration, orientation, preview) : undefined
  const nodes: EditorNode[] = []
  const focusOrigin = focusPage && focusPage.id === selected ? origins.get(focusPage.id) : undefined
  const focusX = focusOrigin?.x
  const focusY = focusOrigin?.y
  const pageWidth = profile?.widthCssPx
  const pageHeight = profile?.heightCssPx

  useEffect(() => {
    if (!focusPage || focusX === undefined || focusY === undefined || !pageWidth || !pageHeight) return
    const frame = requestAnimationFrame(() => {
      if (!canvas.current || !flow.viewportInitialized) return
      const { clientWidth, clientHeight } = canvas.current
      const { x, y, zoom } = flow.getViewport()
      const headingX = x + focusX * zoom
      const headingY = y + (focusY - PAGE_LABEL_HEIGHT) * zoom
      const centerX = focusX + pageWidth / 2
      const centerY = focusY + pageHeight / 2
      if (headingX >= 0 && headingY >= 0 && headingY < clientHeight - PAGE_LABEL_HEIGHT * zoom
        && x + centerX * zoom < clientWidth && y + centerY * zoom < clientHeight) return
      const fittingZoom = Math.min((clientWidth - 64) / pageWidth, (clientHeight - 96) / (pageHeight + PAGE_LABEL_HEIGHT))
      void flow.setCenter(centerX, centerY - PAGE_LABEL_HEIGHT / 2, { zoom: Math.max(0.15, Math.min(zoom, fittingZoom)) })
    })
    return () => cancelAnimationFrame(frame)
  }, [flow, focusPage, focusX, focusY, pageHeight, pageWidth])

  if (profile) {
    for (const [index, page] of pages.entries()) {
      const point = origins.get(page.id)!
      nodes.push({
        id: `page:${page.id}`, type: "page", position: { x: point.x, y: point.y - PAGE_LABEL_HEIGHT },
        width: profile.widthCssPx, height: profile.heightCssPx + PAGE_LABEL_HEIGHT,
        measured: { width: profile.widthCssPx, height: profile.heightCssPx + PAGE_LABEL_HEIGHT },
        draggable: false, selectable: false, style: { pointerEvents: "auto" },
        data: { page, profile, index, home: page.id === configuration.homePageId,
          selected: page.id === selected, showGrid: page.id === activePage, select: () => onSelect(page.id),
          empty: !page.layouts[orientation]?.placements.length,
          addWidget: onAddWidget && (() => onAddWidget(page.id)),
          actions: actions(page, index, pages.length) },
      })
      for (const [widgetIndex, widget] of page.widgets.entries()) {
        const placement = findPlacement(page, orientation, widget.id)
        const local = gridRect(profile, placement ?? { col: 0, row: 0, ...lightFootprint })
        const parkingPoint = parking.find(item => item.orientation === orientation && item.instanceId === widget.id)
        const position = placement ? { x: point.x + local.x, y: point.y + local.y } :
          parkingPoint ?? defaultParking(configuration, page.id, orientation, widgetIndex)
        const node: WidgetNode = {
          id: widget.id, type: "widget", position: transient[widget.id] ?? position,
          width: local.width, height: local.height, measured: { width: local.width, height: local.height },
          zIndex: 2, selected: selectedWidgets.includes(widget.id), draggable: !readOnly, selectable: true,
          data: { widget, rows: placement?.rows ?? 2, supported: widget.definitionId === lightId, parked: !placement, resource: resources.find(item => item.id === widget.bindings.light) },
        }
        if (!readOnly && footprints.length > 1 && placement && selectedWidgets.length === 1 && selectedWidgets[0] === widget.id) {
          node.data.resize = { size: placement, options: footprints, ...gridMetrics(profile), preview: (size, commit) => {
            const moves = size ? [{ id: widget.id, target: { pageId: page.id, placement: { ...placement, ...size } } }] : []
            if (commit) {
              if (size && (size.cols !== placement.cols || size.rows !== placement.rows)) onMoveWidgets(moves)
              setPreview([])
            } else setPreview(moves)
          } }
        }
        if (placement && preview.some(move => move.id === widget.id)) nodes.push({
          ...node, id: `ghost:${widget.id}`, position, selected: false, draggable: false, selectable: false,
          data: { ...node.data, ghost: true },
        })
        nodes.push(node)
      }
    }
    for (const [index, { id, target }] of preview.entries()) {
      if (!("pageId" in target)) continue
      const point = origins.get(target.pageId)
      if (!point) continue
      const rect = gridRect(profile, target.placement)
      const page = pages.find(item => item.id === target.pageId)
      const { col, row } = target.placement
      nodes.push({
        id: `drop:${id}`, type: "drop", draggable: false, selectable: false, zIndex: 3000,
        position: { x: rect.x + point.x, y: rect.y + point.y },
        width: rect.width, height: rect.height, measured: { width: rect.width, height: rect.height },
        data: { invalid: Boolean(problem), issue: index === 0 ? problem : undefined, label: index === 0 && page
          ? `${page.name} · column ${col + 1}, row ${row + 1}` : undefined },
      })
    }
  }

  function readPointer(event: MouseEvent | TouchEvent) {
    const cursor = "clientX" in event ? event : event.touches[0] ?? event.changedTouches[0]
    return cursor ? flow.screenToFlowPosition({ x: cursor.clientX, y: cursor.clientY }) : undefined
  }

  const beginDrag: OnNodeDrag<EditorNode> = (event, primary, group) => {
    const pointer = readPointer(event)
    if (pointer && !dragOrigin.current?.nodes.has(primary.id)) dragOrigin.current = { pointer, nodes: new Map([primary, ...group].map(node => [node.id, { ...node.position }])) }
  }

  function readTargets(event: MouseEvent | TouchEvent, primary: EditorNode, group: EditorNode[]) {
    const pointer = readPointer(event)
    if (!profile || !pointer) return []
    const targetPage = [...origins.entries()].find(([, origin]) => pointer.x >= origin.x && pointer.x < origin.x + profile.widthCssPx
      && pointer.y >= origin.y && pointer.y < origin.y + profile.heightCssPx)
    const { stepX, stepY } = gridMetrics(profile)
    return [primary, ...group.filter(node => node.id !== primary.id)].flatMap<WidgetMove>(node => {
      const source = findWidget(configuration, node.id)
      if (!source) return []
      const drag = dragOrigin.current
      const original = drag?.nodes.get(node.id)
      const point = drag && original
        ? { x: original.x + pointer.x - drag.pointer.x, y: original.y + pointer.y - drag.pointer.y }
        : node.position
      if (!targetPage) return [{ id: node.id, target: { parking: point } }]
      const [pageId, origin] = targetPage
      const col = Math.round((point.x - origin.x - profile.paddingCssPx) / stepX)
      const row = Math.round((point.y - origin.y - profile.paddingCssPx) / stepY)
      const footprint = findPlacement(source.page, orientation, node.id) ?? lightFootprint
      return [{ id: node.id, target: { pageId, placement: { instanceId: node.id, col, row, cols: footprint.cols, rows: footprint.rows } } }]
    })
  }

  const updateDrag: OnNodeDrag<EditorNode> = (event, node, group) => setPreview(readTargets(event, node, group))
  const finishDrag: OnNodeDrag<EditorNode> = (event, node, group) => {
    const moves = readTargets(event, node, group)
    if (moves.length) onMoveWidgets(moves)
    dragOrigin.current = null
    setTransient({})
    setPreview([])
  }

  function recordPointerDown(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as Element
    if (!target.closest(".react-flow__node-widget") || target.closest(".editor-resize")) return
    const pointer = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    dragOrigin.current = {
      pointer, nodes: new Map(nodes.filter(node => node.type === "widget").map(node => [node.id, { ...node.position }])),
    }
  }

  function moveTransient(changes: NodeChangeset<EditorNode>) {
    const positions = changes.getByType("position").flatMap(change => change.dragging && change.position
      ? [[change.id, change.position] as const] : [])
    if (positions.length) setTransient(previous => ({ ...previous, ...Object.fromEntries(positions) }))
  }

  return <div ref={canvas} className="relative min-h-0 flex-1 focus-visible:outline focus-visible:outline-ring" tabIndex={0} data-editor-canvas aria-label="Editor canvas" onPointerDownCapture={recordPointerDown}>
    <ReactFlow key={orientation} nodes={nodes} edges={[]} nodeTypes={nodeTypes}
      defaultViewport={{ x: 32, y: 36, zoom: 0.55 }} minZoom={0.15} maxZoom={2}
      onNodesChange={moveTransient} onNodeDragStart={beginDrag} onNodeDrag={updateDrag} onNodeDragStop={finishDrag}
      onNodeClick={(event, node) => {
        if (node.type !== "widget") return
        const surface = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-editor-canvas]")
        surface?.focus({ preventScroll: true })
        if (event.shiftKey) onSelectWidgets(selectedWidgets.includes(node.id) ? selectedWidgets.filter(id => id !== node.id) : [...selectedWidgets, node.id])
        else onSelectWidgets([node.id])
      }}
      onSelectionEnd={() => {
        const ids = flow.getNodes().filter(node => node.type === "widget" && node.selected).map(node => node.id)
        if (ids.length) onSelectWidgets(ids)
      }}
      nodesConnectable={false} edgesFocusable={false} deleteKeyCode={null} disableKeyboardA11y
      panOnScroll panOnDrag={hand ? true : [1]} zoomOnScroll={false} zoomActivationKeyCode={["Meta", "Control"]}
      selectionOnDrag={!hand} multiSelectionKeyCode="Shift"
      panActivationKeyCode="Space" onPaneClick={() => { onSelect(undefined); onSelectWidgets([]) }} proOptions={{ hideAttribution: true }}>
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
