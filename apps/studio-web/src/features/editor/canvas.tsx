import { widgetFootprintCovers } from "@haku/contracts/widgets"
import { ReactFlow, useReactFlow, useViewportStore, useViewport, type Node, type NodeProps, type NodeChangeset, type OnNodeDrag, type Viewport } from "@xyflow/react"
import { defaultDisplayStyle, DisplaySurface, PagePhotoContext, referenceCellPitch, useBackdropTone, squircleCornerBoost, supportsSquircleCorners, type DisplayStyle } from "@haku/renderer-react"
import { gridPitch, gridRect, gridMetrics, pageProfile, withGutter, type GridProfile, type Orientation, type V1Background, type V1Configuration } from "@haku/contracts"
import { cloneElement, createContext, Fragment, memo, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react"
import type React from "react"
import type { IconSvgElement } from "@hugeicons/react"
import { Add01Icon, GridViewIcon, PencilEdit02Icon, ZoomInIcon, ZoomOutIcon, ZoomSquareIcon } from "@hugeicons/core-free-icons"
import "@xyflow/react/dist/style.css"
import "@haku/renderer-react/style.css"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ContextMenu, ContextMenuItem, ContextMenuPopup, ContextMenuSeparator, ContextMenuShortcut, ContextMenuSub, ContextMenuSubPopup, ContextMenuSubTrigger, ContextMenuTrigger } from "@/components/ui/context-menu"
import { ToolbarButton, ToolbarGroup } from "@/components/ui/toolbar"
import { StudioIcon } from "@/components/haku/icon"
import { LabelBadge } from "@/shell/status-badge"
import { orderedPages } from "@/features/displays/page-order"
import { backgroundImageUrl } from "@/api/client"
import { useBackgroundPhoto } from "@/features/backgrounds/photo-data"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { fitBottomInset, fitSideShare, minCanvasZoom, openingViewport, PAGE_BEZEL_SIZE, pageLabelSpace, pageOrigins, pageStyle, pageTop, pageTopInset, type DraftWidget, type EditorPage, type ParkedPosition, type Point } from "./model"
import { findPlacement, findWidget, parkedFootprint, placementIssue, type Footprint, type WidgetMove } from "./placement"
import { widgetName, type BindableLight } from "./widget-inspector"
import { showsBackground, showsTextOnBackground, resizeTransition, StillWidgets, WidgetResize } from "@haku/renderer-react/widgets"
import { dotsTransform, WorkspaceDots } from "./workspace-dots"
import { defaultFootprint, footprintsFor, fullPageWidgetOf, needsSetup, PageGrid, presentedInput, unplacedSize, unplacedSpots, useOwnResources, WidgetPreview, type CatalogEntry, type WidgetCatalog } from "./catalog"
import "./editor.css"

/** Viewport animation lengths, as in the editor spike: quick for zoom steps, longer when travelling to a page or widget. */
const zoomDuration = 150
const fitDuration = 200
const revealDuration = 300

function fitPadding(chrome: number) {
  const side = `${fitSideShare * 100}%` as const
  return { top: `${pageTopInset(chrome)}px`, left: side, right: side, bottom: `${fitBottomInset}px` } as const
}

function keepPageLabelVisible(previous: Viewport, next: Viewport, chrome: number) {
  const previousTop = previous.y + pageTop * previous.zoom
  const nextTop = next.y + pageTop * next.zoom
  if (previous.zoom === next.zoom || previousTop < chrome + pageLabelSpace || nextTop >= pageTopInset(chrome)) return next
  return { ...next, y: pageTopInset(chrome) - pageTop * next.zoom }
}

/**
 * One action in a page, widget or canvas context menu. `shortcut` is the key it pairs with the platform modifier, as "C",
 * or "Shift+Z" when Shift joins it.
 */
export type EditorMenuEntry = {
  label: string; icon?: IconSvgElement; onSelect?: () => void; disabled?: boolean; destructive?: boolean; separatorBefore?: boolean; shortcut?: string
  /** Opens a submenu of these choices instead of acting, as Move to page does. */
  items?: { label: string; onSelect: () => void; disabled?: boolean }[]
}

const apple = () => typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform)

/** A shortcut as the platform writes it: ⌘C and ⇧⌘Z on Apple devices, Ctrl+C and Ctrl+Shift+Z elsewhere. */
export function shortcutLabel(shortcut: string) {
  const shift = shortcut.startsWith("Shift+")
  const key = shift ? shortcut.slice("Shift+".length) : shortcut
  return apple() ? `${shift ? "⇧" : ""}⌘${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`
}

/** A shortcut for `aria-keyshortcuts`, such as Meta+C or Meta+Shift+Z. */
export function shortcutKeys(shortcut: string) {
  return `${apple() ? "Meta" : "Control"}+${shortcut}`
}

/**
 * Opens `entries` on right-click (or the context-menu key) anywhere on `children`, which render as the trigger element.
 * Entries given as a function are only worked out when the menu opens, and the menu is only built while it shows:
 * every page and widget has one, and building them all on each canvas redraw made a display with many pages lag.
 */
function NodeMenu({ label, entries, onOpen, trigger, children }: {
  label: string; entries?: EditorMenuEntry[] | (() => EditorMenuEntry[]); onOpen?: () => void; trigger: React.ReactElement; children: ReactNode
}) {
  const [shown, setShown] = useState(false)
  if (!entries || (Array.isArray(entries) && !entries.length)) return cloneTrigger(trigger, children)
  return <ContextMenu onOpenChange={open => { if (open) setShown(true) }} onOpenChangeComplete={open => { if (!open) setShown(false) }}>
    <ContextMenuTrigger render={trigger} onContextMenu={() => onOpen?.()}>{children}</ContextMenuTrigger>
    {shown && <NodeMenuPopup label={label} entries={typeof entries === "function" ? entries() : entries} />}
  </ContextMenu>
}

function NodeMenuPopup({ label, entries }: { label: string; entries: EditorMenuEntry[] }) {
  return <ContextMenuPopup aria-label={label} align="start">
    {entries.map(entry => <Fragment key={entry.label}>
      {entry.separatorBefore && <ContextMenuSeparator />}
      {entry.items ? <ContextMenuSub>
        <ContextMenuSubTrigger disabled={entry.disabled}>{entry.icon && <StudioIcon icon={entry.icon} />}{entry.label}</ContextMenuSubTrigger>
        <ContextMenuSubPopup aria-label={entry.label}>
          {entry.items.map(item => <ContextMenuItem key={item.label} disabled={item.disabled} onClick={item.onSelect}>
            <span className="block max-w-56 truncate" title={item.label}>{item.label}</span>
          </ContextMenuItem>)}
        </ContextMenuSubPopup>
      </ContextMenuSub> : <ContextMenuItem disabled={entry.disabled} variant={entry.destructive ? "destructive" : "default"} onClick={entry.onSelect}
        aria-keyshortcuts={entry.shortcut && shortcutKeys(entry.shortcut)}>
        {entry.icon && <StudioIcon icon={entry.icon} />}{entry.label}
        {entry.shortcut && <ContextMenuShortcut aria-hidden>{shortcutLabel(entry.shortcut)}</ContextMenuShortcut>}
      </ContextMenuItem>}
    </Fragment>)}
  </ContextMenuPopup>
}

function cloneTrigger(trigger: React.ReactElement, children: ReactNode) {
  return cloneElement(trigger, undefined, children)
}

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
  /** Right-click actions, worked out when the menu opens. */
  menu?: () => EditorMenuEntry[]
  /** Renames the page from its name field; absent when read-only. */
  rename?: (name: string) => void
  /** Changes when the page's name field should take focus, as after Add page or Rename. */
  editName?: number
  /** The display's look with the page's overrides; the reference style without display settings. */
  style?: DisplayStyle
  background: V1Background | null
  /** Whether the page shows text right on its background, so a light one is shaded behind it. */
  shade: boolean
  /** The page's Full Page widget, whose own background replaces the page's. */
  fullPage?: { widget: DraftWidget; entry?: CatalogEntry }
  resources: readonly BindableLight[]
}, "page">

/** Guide positions inside the guides box: its edges and every gutter centre between cells. */
function guidePositions(count: number, step: number) {
  return [0, ...Array.from({ length: count - 1 }, (_, index) => (index + 1) * step), "100%"]
}

/**
 * Lines through the centre of every gutter, with the outer lines the same half-gap outside the outer cells,
 * so each cell sits in the middle of its lines and the selection ring runs along them.
 */
function GridGuides({ profile }: { profile: GridProfile }) {
  const { stepX, stepY } = gridMetrics(profile)
  const halfGap = profile.gapCssPx / 2
  const columns = guidePositions(profile.cols, stepX)
  const rows = guidePositions(profile.rows, stepY)

  return <div className="editor-grid-guides" aria-hidden style={{
    inset: profile.paddingCssPx - halfGap,
    "--editor-grid-step-x": `${stepX}px`,
    "--editor-grid-first-column": `${stepX}px`,
  } as CSSProperties}>
    {columns.map(left => <span key={left} className="editor-grid-column" style={{ left }} />)}
    {rows.map(top => <span key={top} className="editor-grid-row" style={{ top }}>
      <span className="editor-grid-row-dots" />
    </span>)}
  </div>
}

/**
 * A page's name as a ghost field: no outline or fill, the name itself is the input, and the pencil beside it focuses it.
 * Enter or leaving the field saves; Escape puts the name back.
 */
function PageName({ page, index, rename, editName, select }: { page: EditorPage; index: number; rename: (name: string) => void; editName?: number; select: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const cancelled = useRef(false)
  const [value, setValue] = useState(page.name)
  useEffect(() => setValue(page.name), [page.name])
  useEffect(() => {
    if (!editName) return
    const frame = requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [editName])
  function save() {
    const name = value.trim()
    if (cancelled.current || !name) setValue(page.name)
    else if (name !== page.name) rename(name)
    cancelled.current = false
  }
  return <div className="flex min-w-0 items-center gap-1.5">
    {!page.cover && <span aria-hidden className="font-mono text-xs text-haku-secondary">{String(index + 1).padStart(2, "0")}</span>}
    <Input unstyled nativeInput ref={input} className="editor-page-name nodrag nopan inline-flex min-w-0" aria-label="Page name" maxLength={120}
      value={value} onChange={event => setValue(event.target.value)} onFocus={select} onBlur={save} onKeyDown={event => {
        event.stopPropagation()
        if (event.key === "Enter") event.currentTarget.blur()
        if (event.key === "Escape") {
          cancelled.current = true
          event.currentTarget.blur()
        }
      }} />
    <Button variant="ghost" size="icon-xs" className="nodrag nopan text-haku-secondary" aria-label={`Rename ${page.name}`} title="Rename page" onClick={() => {
      input.current?.focus()
      input.current?.select()
    }}><StudioIcon icon={PencilEdit02Icon} /></Button>
  </div>
}

/** Sets the zoom on one part that keeps its screen size: see --editor-zoom in editor.css. */
const zoomStyle = (zoom: number) => ({ "--editor-zoom": zoom }) as CSSProperties
const useZoom = () => useViewportStore(state => state.transform[2])

const SettledZoomContext = createContext(1)
/**
 * The zoom once it rests, for the widgets' rings. They are part of the pages' drawing, so in Safari a new stroke width at
 * each step of a zoom would draw every page again; until it rests they scale with the pages (HAK-700).
 */
function SettledZoom({ children }: { children: ReactNode }) {
  const zoom = useZoom()
  const [settled, setSettled] = useState(zoom)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(zoom), 300)
    return () => clearTimeout(timer)
  }, [zoom])
  return <SettledZoomContext.Provider value={settled}>{children}</SettledZoomContext.Provider>
}

function PageLabel({ children }: { children: ReactNode }) {
  return <div className="editor-page-label absolute inset-s-0 top-0 flex h-7 items-center gap-2" style={zoomStyle(useZoom())}>{children}</div>
}

/** A widget's selection, hover and attention rings, apart from its tile so a zoom restyles only them. */
function WidgetRings() {
  return <span aria-hidden className="editor-rings" style={zoomStyle(useContext(SettledZoomContext))} />
}

function PageFrame({ data }: NodeProps<PageNode>) {
  const { page, profile } = data
  const photo = useBackgroundPhoto(data.background, profile)
  return <NodeMenu label={`Actions for ${page.name}`} entries={data.menu} onOpen={data.select}
    trigger={<div className="relative" />}>
    <PageLabel>
      {data.rename ? <PageName page={page} index={data.index} rename={data.rename} editName={data.editName} select={data.select} />
        : <Button className="nodrag nopan h-7 min-w-0 justify-start px-0 font-normal hover:bg-transparent" variant="ghost" onClick={data.select}>
          {!page.cover && <span aria-hidden className="font-mono text-xs text-haku-secondary">{String(data.index + 1).padStart(2, "0")}</span>}
          <span className="truncate">{page.name}</span>
        </Button>}
      {data.home && <LabelBadge>Home</LabelBadge>}
      {/* A cover page (HAK-326) shows above the pages only while its event lasts. */}
      {page.cover && <LabelBadge>Cover</LabelBadge>}
      <div className="editor-page-actions nodrag nopan ms-auto">{data.actions}</div>
    </PageLabel>
    <DisplayBezel size={PAGE_BEZEL_SIZE} selected={data.selected} style={{ marginInline: PAGE_BEZEL_SIZE, top: PAGE_BEZEL_SIZE }}>
      <DisplaySurface style={data.style}><PageGrid page={page} fullPage={data.fullPage} resources={data.resources} layout={undefined} profile={profile} background={data.background} shade={data.shade}
        imageUrl={backgroundImageUrl} photo={photo} blurInBrowser renderWidget={() => null}
        // Only the page being worked on runs its shader: one moving full-screen shader per page is too much at once.
        backgroundStill={!data.selected} /></DisplaySurface>
      {data.showGrid && <GridGuides profile={profile} />}
      {data.empty && <div className="pointer-events-none absolute inset-0 grid place-content-center gap-2 text-center text-white [text-shadow:0_1px_4px_#000]">
        <p className="text-2xl font-medium">Empty page</p>
        {data.addWidget && <p className="text-[23px] text-white/75">Drag a widget here, or add one.</p>}
        {data.addWidget && <Button variant="outline" size="lg" className="nodrag nopan pointer-events-auto mx-auto mt-2 min-h-12 gap-3 [text-shadow:none] sm:px-5 sm:text-[22px]"
          aria-label={`Add widget to ${page.name}`} onClick={data.addWidget}><StudioIcon icon={Add01Icon} className="size-6" />Add widget</Button>}
      </div>}
    </DisplayBezel>
  </NodeMenu>
}

type WidgetNode = Node<{
  widget: DraftWidget; rows: number; cols: number; entry?: CatalogEntry; resources: readonly BindableLight[]
  /** The page's grid: tiles draw at its real cell size, pitch and zoom (as the display does). */
  profile: GridProfile
  /** On a page that isn't being worked on: nothing in the tile loops. */
  still: boolean
  parked?: boolean; ghost?: boolean; dragging?: boolean
  /** Fills its page: clipped to the screen's rounded corners, not a tile's. */
  fullPage?: boolean
  /** Its empty places show Add, on the page being worked on. */
  places?: boolean
  /** Not ready to publish: an input still needs a resource. */
  attention?: boolean
  resize?: { size: Footprint; options: Footprint[]; stepX: number; stepY: number; preview: (size?: Footprint, commit?: boolean) => void
    /** The outline of the size being dragged to: the handle sits on its corner. */
    outline?: { width: number; height: number; corner: Corner } }
  menu?: () => EditorMenuEntry[]; openMenu?: () => void
  /** Half the grid gap: the selection ring and resize arc run along the gutter centre this far outside the widget. */
  ringOffset?: number
  style?: DisplayStyle
  /** The page background a placed widget is seen on, for a bare tile's text colours (ADR-032 amendment, bare tiles). */
  backdrop?: V1Background | null
}, "widget">
type DropNode = Node<{ invalid: boolean; label?: string; issue?: string; corner: Corner }, "drop">
type EditorNode = PageNode | WidgetNode | DropNode

/** Widget corner radius in display pixels. */
const widgetRadius = 16

/**
 * A widget's corner as the display draws it: its radius in display pixels and its shape. Where the browser draws
 * corner-shape, a rounded rectangle is a squircle at squircleCornerBoost × the radius (ADR-032), so the outlines take
 * the same shape and size; capsules stay round.
 */
type Corner = { radius: number; shape: "round" | "squircle" }
const squircles = supportsSquircleCorners()
const rectCorner = (radius: number): Corner => squircles ? { radius: radius * squircleCornerBoost, shape: "squircle" } : { radius, shape: "round" }
const defaultCorner = rectCorner(widgetRadius)
/** How what sits on a widget's edges moves as it glides to a new size. */
const glide = typeof CSS !== "undefined" && typeof CSS.supports === "function" ? resizeTransition() : "0s"

/**
 * The resize control: a thick rounded arc on the selection ring's centre line at the bottom-right corner.
 * The ring runs through the gutter centre, `offset` display pixels outside the widget; the arc is drawn in
 * screen pixels so its stroke keeps its size at every zoom.
 */
/**
 * The corner radius a widget draws with on the display at a footprint: a capsule's half height (or width), otherwise
 * the display's corner size at this grid's scale and corner scale, as the renderer's --hd2-corner. The shape comes from
 * the same rule the renderer uses (ADR-032): a control on one row or one column is a capsule, so a switch is a pill at
 * 2×1 and a rounded rect at 2×2, and hover, selection, resize and drop outlines follow it.
 */
function widgetCorner(data: WidgetNode["data"], width: number, height: number, footprint = { cols: data.cols, rows: data.rows }): Corner {
  const manifest = data.entry?.manifest
  // The widget declares its tile shape per layout (doc 31); a capsule's corner is half its short side.
  if (manifest?.layouts.find(layout => widgetFootprintCovers(layout.footprint, `${footprint.cols}x${footprint.rows}`))?.shape === "capsule") return { radius: Math.min(width, height) / 2, shape: "round" }
  const style = data.style
  return rectCorner(style ? widgetRadius * (style.cellPitch / referenceCellPitch) * style.cornerScale : widgetRadius)
}

/**
 * Points along a squircle corner (superellipse(2): |x|⁴ + |y|⁴ = 1) of this radius about its centre, from `from` to `to`
 * degrees of the parameter, as an SVG path. The circular arc's parameter is its angle; here it is the same parameter
 * pushed through the superellipse, so the handle covers the same stretch of the corner.
 */
function squirclePath(centre: number, radius: number, from: number, to: number) {
  const steps = 24
  const points = Array.from({ length: steps + 1 }, (_, index) => {
    const t = (from + (to - from) * index / steps) * Math.PI / 180
    return `${centre + radius * Math.sqrt(Math.cos(t))} ${centre + radius * Math.sqrt(Math.sin(t))}`
  })
  return `M ${points.join(" L ")}`
}

function ResizeArc({ zoom, offset, corner: { radius: cornerSize, shape } }: { zoom: number; offset: number; corner: Corner }) {
  const radius = (cornerSize + offset) * zoom
  const corner = -cornerSize * zoom
  const point = (degrees: number) => {
    const angle = degrees * Math.PI / 180
    return `${corner + radius * Math.cos(angle)} ${corner + radius * Math.sin(angle)}`
  }
  const margin = 8
  const box = { x: corner - margin, size: radius + 2 * margin }
  const path = shape === "squircle" ? squirclePath(corner, radius, 6, 84) : `M ${point(6)} A ${radius} ${radius} 0 0 1 ${point(84)}`
  return <svg aria-hidden className="editor-resize-arc" viewBox={`${box.x} ${box.x} ${box.size} ${box.size}`}
    style={{ left: box.x, top: box.x, width: box.size, height: box.size }}>
    <path className="editor-resize-hit" d={path} />
    <path className="editor-resize-border" d={path} />
    <path className="editor-resize-stroke" d={path} />
  </svg>
}

type ResizeControl = NonNullable<WidgetNode["data"]["resize"]>

/**
 * The resize handle, apart from the widget it sits on: it alone follows the canvas zoom, so panning and zooming
 * redraw only the selected widget's handle, not every widget on every page.
 */
function ResizeHandle({ resize, offset, corner, width, height }: { resize: ResizeControl; offset: number; corner: Corner; width: number; height: number }) {
  const at = resize.outline ?? { width, height, corner }
  const start = useRef<Point | null>(null)
  const { zoom } = useViewport()

  function resizeAt(event: PointerEvent<HTMLElement>, commit?: boolean) {
    if (!start.current) return
    const cols = resize.size.cols + (event.clientX - start.current.x) / (resize.stepX * zoom)
    const rows = resize.size.rows + (event.clientY - start.current.y) / (resize.stepY * zoom)
    const distance = (size: Footprint) => Math.hypot(size.cols - cols, size.rows - rows)
    const closest = resize.options.reduce((best, option) => distance(option) < distance(best) ? option : best, resize.size)
    resize.preview(closest, commit)
    if (commit) start.current = null
  }

  return <button type="button" className="editor-resize nodrag nopan" aria-label="Resize widget" style={{ ...zoomStyle(zoom), left: at.width, top: at.height }}
    onPointerDown={event => {
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = { x: event.clientX, y: event.clientY }
    }}
    onPointerMove={event => resizeAt(event)}
    onPointerUp={event => resizeAt(event, true)}
    onLostPointerCapture={() => { start.current = null; resize.preview() }}
    onKeyDown={event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      // Inside a range (doc 36) arrows grow and shrink one side; elsewhere Left and Right step through the sizes.
      const { cols, rows } = resize.size
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]!
      const beside = resize.options.find(size => size.cols === cols + step[0]! && size.rows === rows + step[1]!)
      const current = resize.options.findIndex(size => size.cols === cols && size.rows === rows)
      const next = beside ?? (step[1] ? undefined : resize.options[current + step[0]!])
      if (next) resize.preview(next, true)
    }}><ResizeArc zoom={zoom} offset={offset} corner={at.corner} /></button>
}

type TileProps = { style?: DisplayStyle; widget: DraftWidget; entry?: CatalogEntry; rows: number; cols: number; resources: readonly BindableLight[]; profile: GridProfile; places?: boolean }

function sameFields<T extends object>(a: T | undefined, b: T | undefined) {
  if (a === b) return true
  if (!a || !b) return false
  const keys = Object.keys(a) as (keyof T)[]
  return keys.length === Object.keys(b).length && keys.every(key => Object.is(a[key], b[key]))
}

/** Whether a tile would draw the same: edits that copy the whole draft leave an unchanged widget equal, if not the same object. */
function sameTile(a: TileProps, b: TileProps) {
  return a.entry === b.entry && a.places === b.places && a.rows === b.rows && a.cols === b.cols && a.resources === b.resources
    && sameFields(a.style, b.style) && sameFields(a.profile, b.profile)
    && (a.widget === b.widget || JSON.stringify(a.widget) === JSON.stringify(b.widget))
}

/**
 * A widget drawn as the display draws it. Drawing one is the canvas's heaviest work, so a tile only draws again when
 * something it shows changes: not when another widget is selected, dragged or edited, or the canvas moves.
 */
const WidgetTile = memo(function WidgetTile({ style, ...preview }: TileProps) {
  return <DisplaySurface style={style}><WidgetPreview {...preview} /></DisplaySurface>
}, sameTile)

function WidgetFrame({ data, selected, width = 0, height = 0 }: NodeProps<WidgetNode>) {
  const corner: Corner = data.fullPage ? { radius: PAGE_BEZEL_SIZE, shape: "round" } : widgetCorner(data, width, height)
  const photo = useBackgroundPhoto(data.backdrop, data.profile)
  const tone = useBackdropTone(data.backdrop, backgroundImageUrl, data.style ?? defaultDisplayStyle, photo)
  const style = data.style && { ...data.style, backdrop: tone }
  const bare = !!data.entry && !showsBackground(data.entry.manifest, data.widget.settings)
  const showSelection = selected && !data.ghost && !data.dragging
  // Only this widget's own devices: a live value for another device leaves its tile alone.
  const own = useOwnResources(data.widget, data.resources)
  const frame = useRef<HTMLDivElement>(null)

  return <NodeMenu label={`Actions for ${widgetName(data.widget, data.entry)}`} entries={data.ghost ? undefined : data.menu} onOpen={data.openMenu}
    trigger={<div className="editor-widget" data-full-page={data.fullPage || undefined} data-selected={showSelection} data-ghost={data.ghost} data-bare={bare || undefined} data-attention={data.attention && !data.ghost || undefined}
      style={{ "--editor-ring-offset": `${data.ringOffset ?? 4}px`, "--editor-widget-radius": `${corner.radius}px`, "--editor-corner-shape": corner.shape, "--editor-glide": glide } as CSSProperties} />}>
    <PagePhotoContext.Provider value={photo}><StillWidgets still={data.still}><WidgetResize footprint={`${data.cols}x${data.rows}`} follow={frame}><WidgetTile style={style} widget={data.widget} entry={data.entry} rows={data.rows} cols={data.cols} resources={own} profile={data.profile} places={data.places} /></WidgetResize></StillWidgets></PagePhotoContext.Provider>
    <div ref={frame} className="editor-frame">
      <WidgetRings />
      {data.parked && !data.ghost && <div aria-hidden className="editor-parked-outline" style={{ borderRadius: corner.radius + 13, cornerShape: corner.shape } as CSSProperties} />}
    </div>
    {data.resize && showSelection && <ResizeHandle resize={data.resize} offset={data.ringOffset ?? 4} corner={corner} width={width} height={height} />}
  </NodeMenu>
}

function DropFrame({ data }: NodeProps<DropNode>) {
  return <div className="editor-drop size-full" data-invalid={data.invalid} style={{ borderRadius: data.corner.radius, cornerShape: data.corner.shape } as CSSProperties}>
    {data.label && <div className="absolute top-full mt-2 w-max max-w-[28rem] wrap-anywhere rounded-md border bg-popover px-3 py-1.5 text-lg font-medium shadow-md"
      role="status">
      {data.label}
      {data.issue && <p className="text-destructive">{data.issue}</p>}
    </div>}
  </div>
}

const nodeTypes = { page: PageFrame, widget: WidgetFrame, drop: DropFrame }

export function EditorCanvas({ configuration, orientation, selected, focusPage, focusWidget, onSelect, onAddWidget, actions, pageMenu, widgetMenu, canvasMenu = [], toolbar,
  selectedWidgets, onSelectWidgets, onPickPlace, onMoveWidgets, parking, resources, catalog, readOnly = false, chrome = 0, displayStyle, displayBackground = null, gutter, onRenamePage, editName }: {
  /** Renames a page from the name field above it; absent when read-only. */
  onRenamePage?: (id: string, name: string) => void
  /** A page whose name field should take focus; `token` changes for each request. */
  editName?: { id: string; token: number }
  /** The display's settings as a style, so pages preview as they will look; omitted in fixtures. */
  displayStyle?: Omit<DisplayStyle, "cellPitch">
  /** Opens with whole pages in view instead of at 100%. */
  /** The display-wide background from the display's settings, behind pages without their own. */
  displayBackground?: V1Background | null
  /** The display's Gutters setting, for drawing its pages. */
  gutter: number
  configuration: V1Configuration
  orientation: Orientation
  selected: string | undefined
  focusPage?: { id: string }
  /** A widget chosen outside the canvas, such as from the page inspector, to bring into view. */
  focusWidget?: { id: string }
  onSelect: (id?: string) => void
  onAddWidget?: (id: string) => void
  actions: (page: EditorPage, index: number, total: number) => ReactNode
  /** Right-click actions for a page; none when read-only. */
  pageMenu?: (page: EditorPage, index: number, total: number) => EditorMenuEntry[]
  /** Right-click actions for a widget; none when read-only. */
  widgetMenu?: (id: string) => EditorMenuEntry[]
  /** Right-click actions for empty canvas, shown before the zoom actions. */
  canvasMenu?: EditorMenuEntry[]
  toolbar: ReactNode
  selectedWidgets: string[]
  onSelectWidgets: (ids: string[]) => void
  /** Picks a complication for a place on a Full Page. */
  onPickPlace?: (pageId: string, widgetId: string, slot: string) => void
  onMoveWidgets: (moves: WidgetMove[]) => void
  parking: ParkedPosition[]
  resources: readonly BindableLight[]
  /** Installed widgets, for each instance's renderer and allowed footprints. */
  catalog: WidgetCatalog
  readOnly?: boolean
  /** Height of the editor controls floating over the top of the canvas. */
  chrome?: number
}) {
  const flow = useReactFlow<EditorNode>()
  const canvas = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  const zoom = useCanvasZoom(chrome)
  // The canvas is measured before it first draws, and again for each orientation, so it opens on its page without a jump.
  const [opening, setOpening] = useState<{ orientation: Orientation; width: number; height: number }>()
  useLayoutEffect(() => {
    if (canvas.current) setOpening({ orientation, width: canvas.current.clientWidth, height: canvas.current.clientHeight })
  }, [orientation])
  const gestureViewport = useRef<Viewport | null>(null)
  const dragOrigin = useRef<{ pointer: Point; nodes: Map<string, Point> } | null>(null)
  const [transient, setTransient] = useState<Record<string, Point>>({})
  const [preview, setPreview] = useState<WidgetMove[]>([])
  // Where each held widget draws while dragged, scaled to the grid of the page under the pointer.
  const [held, setHeld] = useState<Record<string, Point>>({})
  const [parkedResize, setParkedResize] = useState<{ id: string; size: Footprint } | null>(null)
  const profile = configuration.profiles[orientation]
  const pages = orderedPages(configuration)
  const origins = profile ? pageOrigins(configuration, profile) : new Map<string, Point>()
  const activeTarget = preview[0]?.target
  const picked = selectedWidgets[0] ? findWidget(configuration, selectedWidgets[0]) : undefined
  const selectedPage = pages.find(page => page.id === selected)
  const activePage = activeTarget ? ("pageId" in activeTarget ? activeTarget.pageId : undefined)
    : picked && findPlacement(picked.page, orientation, picked.widget.id) ? picked.page.id
    : selectedPage && !selectedPage.layouts[orientation]?.placements.length ? selectedPage.id : undefined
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
      const headingX = x + (focusX - PAGE_BEZEL_SIZE) * zoom
      const headingY = y + (focusY - PAGE_BEZEL_SIZE) * zoom - pageLabelSpace
      const centerX = focusX + pageWidth / 2
      const centerY = focusY + pageHeight / 2
      if (headingX >= 0 && headingY >= chrome && headingY < clientHeight - 28
        && x + centerX * zoom < clientWidth && y + centerY * zoom < clientHeight) return
      void flow.fitView({ nodes: [{ id: `page:${focusPage.id}` }], maxZoom: zoom, padding: fitPadding(chrome), duration: revealDuration })
    })
    return () => cancelAnimationFrame(frame)
  }, [chrome, flow, focusPage, focusX, focusY, pageHeight, pageWidth])

  useEffect(() => {
    if (!focusWidget) return
    const frame = requestAnimationFrame(() => {
      const node = flow.getNode(focusWidget.id)
      if (!canvas.current || !node || !flow.viewportInitialized) return
      const width = node.measured?.width ?? node.width ?? 0
      const height = node.measured?.height ?? node.height ?? 0
      const { x, y, zoom } = flow.getViewport()
      const left = x + node.position.x * zoom
      const top = y + node.position.y * zoom
      const { clientWidth, clientHeight } = canvas.current
      if (left >= 16 && top >= chrome && left + width * zoom <= clientWidth - 16 && top + height * zoom <= clientHeight - 88) return
      void flow.setCenter(node.position.x + width / 2, node.position.y + height / 2, { zoom: Math.max(zoom, 0.6), duration: revealDuration })
    })
    return () => cancelAnimationFrame(frame)
  }, [chrome, flow, focusWidget])

  const placedChrome = useRef(chrome)
  const userMoved = useRef(false)
  useEffect(() => {
    const previous = placedChrome.current
    if (previous === chrome || !flow.viewportInitialized) return
    placedChrome.current = chrome
    const viewport = flow.getViewport()
    if (!userMoved.current) void flow.setViewport({ ...viewport, y: viewport.y + chrome - previous })
  }, [chrome, flow])

  // Every page is the display's screen size; a page with its own zoom has its own grid on it (ADR-028).
  const gridOf = (page: EditorPage) => {
    const own = pageProfile(configuration, page, orientation) ?? profile!
    return page.fullPage ? own : withGutter(own, gutter)
  }
  const styleFor = (page: EditorPage): DisplayStyle | undefined => displayStyle && profile
    ? { ...pageStyle(displayStyle, page), cellPitch: gridPitch(gridOf(page)) } : undefined
  if (profile) {
    /** A dragged widget over another page draws as it would there: that page's cell size, zoom and look. */
    function heldNode(node: WidgetNode): WidgetNode {
      const position = held[node.id] ?? node.position
      const move = preview.find(item => item.id === node.id)
      const target = move && "pageId" in move.target ? move.target : undefined
      const page = target && pages.find(item => item.id === target.pageId)
      if (!target || !page || page.fullPage) return { ...node, position }
      const grid = gridOf(page)
      const { width, height } = gridRect(grid, target.placement)
      return {
        ...node, position, width, height, measured: { width, height },
        data: { ...node.data, profile: grid, ringOffset: grid.gapCssPx / 2, style: styleFor(page),
          backdrop: page.background ?? displayBackground },
      }
    }
    for (const [index, page] of pages.entries()) {
      const point = origins.get(page.id)!
      const grid = gridOf(page)
      const width = profile.widthCssPx + 2 * PAGE_BEZEL_SIZE
      const height = profile.heightCssPx + 2 * PAGE_BEZEL_SIZE
      nodes.push({
        id: `page:${page.id}`, type: "page", position: { x: point.x - PAGE_BEZEL_SIZE, y: point.y - PAGE_BEZEL_SIZE },
        width, height, measured: { width, height },
        draggable: false, selectable: false, style: { pointerEvents: "auto" },
        data: { page, profile: grid, index, home: page.id === configuration.homePageId,
          selected: page.id === selected, showGrid: !readOnly && page.id === activePage && !page.fullPage, select: () => onSelect(page.id),
          empty: !page.fullPage && !page.layouts[orientation]?.placements.length,
          addWidget: onAddWidget && (() => onAddWidget(page.id)),
          actions: actions(page, index, pages.length), menu: readOnly || !pageMenu ? undefined : () => pageMenu(page, index, pages.length),
          rename: !readOnly && onRenamePage ? name => onRenamePage(page.id, name) : undefined,
          editName: editName?.id === page.id ? editName.token : undefined,
          style: styleFor(page), background: page.background ?? displayBackground,
          shade: showsTextOnBackground(page, page.layouts[orientation]?.placements, id => catalog.get(id)?.manifest),
          fullPage: fullPageWidgetOf(page, catalog), resources },
      })
      const spots = unplacedSpots(configuration, parking, page, orientation, catalog)
      for (const widget of page.widgets) {
        const placement = findPlacement(page, orientation, widget.id)
        const entry = catalog.get(widget.definitionId)
        const footprints = footprintsFor(entry)
        const size = placement ?? unplacedSize(catalog, parking, orientation, widget)
        // A Full Page widget (0×0) fills the page frame; it isn't dragged or resized.
        const fullPage = page.fullPage?.instanceId === widget.id
        const local = fullPage ? { x: 0, y: 0, width: profile.widthCssPx, height: profile.heightCssPx } : gridRect(grid, { col: 0, row: 0, ...size, ...placement })
        const position = placement ? { x: point.x + local.x, y: point.y + local.y } : spots.get(widget.id)!
        const node: WidgetNode = {
          id: widget.id, type: "widget", position: transient[widget.id] ?? position,
          width: local.width, height: local.height, measured: { width: local.width, height: local.height },
          zIndex: 2, selected: !readOnly && selectedWidgets.includes(widget.id), draggable: !readOnly && !fullPage, selectable: !readOnly,
          data: { widget, rows: size.rows, cols: size.cols, profile: grid,
            entry, resources, parked: !placement, fullPage, dragging: Boolean(transient[widget.id]), attention: !readOnly && needsSetup(widget, entry, resources, presentedInput(page, widget, entry)),
            menu: readOnly || !widgetMenu ? undefined : () => widgetMenu(widget.id), still: page.id !== selected, places: fullPage && !page.cover && !!onPickPlace && page.id === selected, ringOffset: grid.gapCssPx / 2, style: styleFor(page),
            backdrop: placement || fullPage ? page.background ?? displayBackground : null,
            openMenu: () => { if (!selectedWidgets.includes(widget.id)) onSelectWidgets([widget.id]) } },
        }
        // An unplaced widget resizes as a placed one does: an outline shows the new size, which it takes on release.
        if (!readOnly && !fullPage && footprints.length > 1 && !placement && selectedWidgets.length === 1 && selectedWidgets[0] === widget.id) {
          let outline: ResizeControl["outline"]
          const current = size, next = parkedResize?.id === widget.id ? parkedResize.size : undefined
          if (next) {
            const { width, height } = gridRect(grid, { col: 0, row: 0, ...next })
            const corner = widgetCorner(node.data, width, height, next)
            outline = { width, height, corner }
            nodes.push({ id: `drop:${widget.id}`, type: "drop", draggable: false, selectable: false, zIndex: 3000, position, width, height,
              measured: { width, height }, data: { corner, invalid: false } })
          }
          node.data.resize = { size: current, options: footprints, ...gridMetrics(grid), outline, preview: (next, commit) => {
            if (commit) {
              if (next && (next.cols !== current.cols || next.rows !== current.rows)) onMoveWidgets([{ id: widget.id, target: { parking: position, size: next } }])
              setParkedResize(null)
            } else setParkedResize(next ? { id: widget.id, size: next } : null)
          } }
        }
        // A Full Page widget fills its page, so it has no size to change, even when its widget also comes in tile sizes.
        if (!readOnly && !fullPage && footprints.length > 1 && placement && selectedWidgets.length === 1 && selectedWidgets[0] === widget.id) {
          const target = preview.find(move => move.id === widget.id)?.target
          const next = target && "placement" in target && !transient[widget.id] ? target.placement : undefined
          const box = next && gridRect(grid, next)
          const outline = box && { width: box.width, height: box.height, corner: widgetCorner(node.data, box.width, box.height, next) }
          node.data.resize = { size: placement, options: footprints, ...gridMetrics(grid), outline, preview: (size, commit) => {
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
        nodes.push(transient[widget.id] ? heldNode(node) : node)
      }
    }
    for (const [index, { id, target }] of preview.entries()) {
      if (!("pageId" in target)) continue
      const point = origins.get(target.pageId)
      if (!point) continue
      const page = pages.find(item => item.id === target.pageId)
      const rect = gridRect(page ? gridOf(page) : profile, target.placement)
      const { col, row } = target.placement
      // The drop outline takes the dragged widget's own corners, like its hover and selection rings.
      const source = nodes.find((item): item is WidgetNode => item.type === "widget" && item.id === id)
      const corner = source ? widgetCorner(source.data, rect.width, rect.height, target.placement) : defaultCorner
      nodes.push({
        id: `drop:${id}`, type: "drop", draggable: false, selectable: false, zIndex: 3000,
        position: { x: rect.x + point.x, y: rect.y + point.y },
        width: rect.width, height: rect.height, measured: { width: rect.width, height: rect.height },
        data: { corner, invalid: Boolean(problem), issue: index === 0 ? problem : undefined, label: index === 0 && page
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

  /**
   * Where the dragged widgets would land, and where each draws while held. Over a page with another grid (its own
   * zoom), a widget takes that grid's size, so its offset from the pointer scales with the grid step: the pointer keeps
   * the same spot on the widget, and the drop cell is read from the widget as drawn.
   */
  function readTargets(event: MouseEvent | TouchEvent, primary: EditorNode, group: EditorNode[]) {
    const pointer = readPointer(event)
    const positions: Record<string, Point> = {}
    if (!profile || !pointer) return { moves: [], positions }
    const targetPage = [...origins.entries()].find(([, origin]) => pointer.x >= origin.x && pointer.x < origin.x + profile.widthCssPx
      && pointer.y >= origin.y && pointer.y < origin.y + profile.heightCssPx)
    const targetGrid = targetPage ? gridOf(pages.find(page => page.id === targetPage[0])!) : profile
    const { stepX, stepY } = gridMetrics(targetGrid)
    const moves = [primary, ...group.filter(node => node.id !== primary.id)].flatMap<WidgetMove>(node => {
      const source = findWidget(configuration, node.id)
      if (!source) return []
      const drag = dragOrigin.current
      const original = drag?.nodes.get(node.id)
      const sourceStep = gridMetrics(gridOf(source.page))
      const scaleX = targetPage ? stepX / sourceStep.stepX : 1
      const scaleY = targetPage ? stepY / sourceStep.stepY : 1
      const point = drag && original
        ? { x: pointer.x + (original.x - drag.pointer.x) * scaleX, y: pointer.y + (original.y - drag.pointer.y) * scaleY }
        : node.position
      positions[node.id] = point
      if (!targetPage) return [{ id: node.id, target: { parking: point } }]
      const [pageId, origin] = targetPage
      const col = Math.round((point.x - origin.x - targetGrid.paddingCssPx) / stepX)
      const row = Math.round((point.y - origin.y - targetGrid.paddingCssPx) / stepY)
      const footprints = footprintsFor(catalog.get(source.widget.definitionId))
      const footprint = findPlacement(source.page, orientation, node.id) ?? parkedFootprint(parking, orientation, node.id, footprints) ?? defaultFootprint(footprints)
      return [{ id: node.id, target: { pageId, placement: { instanceId: node.id, col, row, cols: footprint.cols, rows: footprint.rows } } }]
    })
    return { moves, positions }
  }

  const updateDrag: OnNodeDrag<EditorNode> = (event, node, group) => {
    const { moves, positions } = readTargets(event, node, group)
    setPreview(moves)
    setHeld(positions)
  }
  const finishDrag: OnNodeDrag<EditorNode> = (event, node, group) => {
    const { moves } = readTargets(event, node, group)
    if (moves.length) onMoveWidgets(moves)
    dragOrigin.current = null
    setTransient({})
    setHeld({})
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

  function styleViewport({ x, y, zoom }: Viewport) {
    if (!dots.current) return
    dots.current.style.transform = dotsTransform({ x, y, zoom })
    dots.current.style.setProperty("--editor-zoom", String(zoom))
  }

  const menu: EditorMenuEntry[] = [
    ...canvasMenu,
    { label: "Fit canvas", icon: GridViewIcon, separatorBefore: canvasMenu.length > 0, onSelect: zoom.fit },
    { label: "Actual size", icon: ZoomSquareIcon, onSelect: () => zoom.zoomTo(() => 1, canvas.current) },
  ]
  return <NodeMenu label="Canvas actions" entries={menu}
    trigger={<div ref={canvas} className="absolute inset-0 focus-visible:outline focus-visible:outline-ring" tabIndex={0} data-editor-canvas aria-label="Editor canvas" onPointerDownCapture={recordPointerDown} />}>
    <WorkspaceDots ref={dots} />
    {opening?.orientation === orientation && profile && <SettledZoom><ReactFlow key={orientation} nodes={nodes} edges={[]} nodeTypes={nodeTypes}
      defaultViewport={openingViewport(configuration, profile, opening, chrome, selected)} minZoom={minCanvasZoom} maxZoom={2}
      onInit={instance => styleViewport(instance.getViewport())} onMove={(_event, viewport) => styleViewport(viewport)}
      onMoveStart={(event, viewport) => { if (event) gestureViewport.current = viewport }}
      onMoveEnd={(event, viewport) => {
        const previous = gestureViewport.current
        if (!event || !previous) return
        userMoved.current = true
        gestureViewport.current = null
        const adjusted = keepPageLabelVisible(previous, viewport, chrome)
        if (adjusted !== viewport) void flow.setViewport(adjusted, { duration: zoomDuration })
      }}
      onNodesChange={moveTransient} onNodeDragStart={beginDrag} onNodeDrag={updateDrag} onNodeDragStop={finishDrag}
      onNodeClick={(event, node) => {
        if (node.type === "page") {
          const target = event.target as Element
          if (!target.closest("button, a, [role=menuitem]")) onSelect(node.id.slice("page:".length))
          return
        }
        if (readOnly || node.type !== "widget") return
        const surface = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-editor-canvas]")
        surface?.focus({ preventScroll: true })
        if (event.shiftKey) onSelectWidgets(selectedWidgets.includes(node.id) ? selectedWidgets.filter(id => id !== node.id) : [...selectedWidgets, node.id])
        else {
          const slot = (event.target as Element).closest<HTMLElement>(".hw-slot")?.dataset.slot
          const page = slot && pages.find(item => item.fullPage?.instanceId === node.id)
          if (page && onPickPlace) onPickPlace(page.id, node.id, slot)
          else onSelectWidgets([node.id])
        }
      }}
      onSelectionEnd={() => {
        const ids = flow.getNodes().filter(node => node.type === "widget" && node.selected).map(node => node.id)
        if (ids.length) onSelectWidgets(ids)
      }}
      nodesConnectable={false} edgesFocusable={false} deleteKeyCode={null} disableKeyboardA11y
      // Dragging empty canvas pans; Shift-drag draws a selection box and Shift-click adds to the selection.
      panOnScroll panOnDrag zoomOnScroll={false} zoomActivationKeyCode={["Meta", "Control"]}
      selectionKeyCode={readOnly ? null : "Shift"} multiSelectionKeyCode="Shift" onPaneClick={() => { onSelect(undefined); onSelectWidgets([]) }} proOptions={{ hideAttribution: true }} /></SettledZoom>}
    {/* The floating tools keep the browser's own menu rather than the canvas's. */}
    <div className="contents" onContextMenu={event => event.stopPropagation()}>{toolbar}</div>
  </NodeMenu>
}

/** Zooms the canvas: to a zoom around its centre, or to fit every page. */
function useCanvasZoom(chrome: number) {
  const flow = useReactFlow()
  // Where a running zoom animation will end, so quick repeated clicks step from that zoom rather than a frame mid-way.
  const pending = useRef<Viewport | null>(null)
  /** Animates to a zoom around the centre of `element`'s canvas, ending where page labels stay clear of the controls. */
  function zoomTo(next: (current: number) => number, element: Element | null) {
    const surface = element?.closest("[data-editor-canvas]")
    if (!surface) return
    const { width, height } = surface.getBoundingClientRect()
    const viewport = pending.current ?? flow.getViewport()
    const target = Math.min(2, Math.max(minCanvasZoom, next(viewport.zoom)))
    const centre = { x: (width / 2 - viewport.x) / viewport.zoom, y: (height / 2 - viewport.y) / viewport.zoom }
    const end = { x: width / 2 - centre.x * target, y: height / 2 - centre.y * target, zoom: target }
    const settled = keepPageLabelVisible(viewport, end, chrome)
    pending.current = settled
    void flow.setViewport(settled, { duration: zoomDuration }).then(() => {
      if (pending.current === settled) pending.current = null
    })
  }
  const fit = () => void flow.fitView({ padding: fitPadding(chrome), maxZoom: 1, duration: fitDuration })
  return { zoomTo, fit }
}

export function EditorZoom({ chrome = 0 }: { chrome?: number }) {
  const { zoom } = useViewport()
  const { zoomTo: zoomAround, fit } = useCanvasZoom(chrome)
  const zoomTo = (next: (current: number) => number, event: { currentTarget: Element }) => zoomAround(next, event.currentTarget)
  return <ToolbarGroup className="gap-0 rounded-md bg-shell p-0.5" aria-label="Canvas zoom">
    <ToolbarButton aria-label="Zoom out" onClick={event => zoomTo(current => current / 1.2, event)}
      render={<Button size="icon-sm" variant="ghost" />}><StudioIcon icon={ZoomOutIcon} /></ToolbarButton>
    <ToolbarButton aria-label="Zoom to 100%" onClick={event => zoomTo(() => 1, event)}
      render={<Button size="sm" variant="ghost" className="font-mono font-normal text-haku-secondary" />}>{Math.round(zoom * 100)}%</ToolbarButton>
    <ToolbarButton aria-label="Zoom in" onClick={event => zoomTo(current => current * 1.2, event)}
      render={<Button size="icon-sm" variant="ghost" />}><StudioIcon icon={ZoomInIcon} /></ToolbarButton>
    <ToolbarButton aria-label="Fit pages" title="Fit pages" onClick={fit}
      render={<Button size="icon-sm" variant="ghost" />}><StudioIcon icon={GridViewIcon} /></ToolbarButton>
  </ToolbarGroup>
}
