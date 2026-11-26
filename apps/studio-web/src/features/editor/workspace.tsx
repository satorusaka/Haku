import { useEffect, useState, type KeyboardEvent, type FormEvent, type ReactNode } from "react"
import { ReactFlowProvider } from "@xyflow/react"
import type { Orientation, V1Configuration } from "@haku/contracts"
import { DisplayGrid, DisplaySurface, LightWidget } from "@haku/renderer-react"
import { useStore } from "zustand"
import { Add01Icon, Mouse21Icon, CursorMove01Icon, Undo02Icon, Redo02Icon } from "@hugeicons/core-free-icons"
import { Alert } from "@/components/ui/alert"
import { ActionMenu } from "@/components/haku/action-menu"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { MenuItem } from "@/components/ui/menu"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { orderedPages } from "@/features/displays/page-order"
import { Brand } from "@/shell/app-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { EditorCanvas, EditorZoom } from "./canvas"
import { addPage, orientationLabel, reorderPage, type DraftWidget, type EditorDraft, type EditorPage } from "./model"
import type { ReviewTarget } from "./publish-review"
import { createEditorStore } from "./store"
import { defaultParking, findPlacement, findWidget, firstFree, generateMissingLayouts, insertWidget, lightFootprint, missingLayouts, moveWidgets, placementIssue, removeWidgets, type Footprint, type WidgetMove } from "./placement"
import { WidgetInspector, lightPreviewState, widgetName, type BindableLight } from "./widget-inspector"

const orientations = ["landscape", "portrait"] as const

export function EditorWorkspace({ name, initial, store: suppliedStore, header, controls, notices, target, lightId, resources = [], footprints = [lightFootprint], readOnly = false, viewConfiguration }: {
  name: string; initial: EditorDraft; store?: ReturnType<typeof createEditorStore>; header?: ReactNode; controls?: ReactNode; notices?: ReactNode; lightId?: string;
  readOnly?: boolean; viewConfiguration?: V1Configuration; target?: ReviewTarget;
  resources?: readonly BindableLight[]; footprints?: Footprint[];
}) {
  const [store] = useState(() => suppliedStore ?? createEditorStore(initial))
  const { draft, before, after, undo, redo, commit } = useStore(store)
  const configuration = viewConfiguration ?? draft.configuration
  const wide = useMediaQuery("(min-width: 1024px)")
  const [selection, setSelection] = useState<string | undefined>(configuration.homePageId ?? undefined)
  const [requestedOrientation, setOrientation] = useState(initial.configuration.defaultOrientation)
  const orientation = configuration.profiles[requestedOrientation] ? requestedOrientation : configuration.defaultOrientation
  const [hand, setHand] = useState(false)
  const [widgetIds, setWidgetIds] = useState<string[]>([])
  const [picker, setPicker] = useState(false)
  const [reason, setReason] = useState("")
  const [editPage, setEditPage] = useState<{ id?: string; name: string } | null>(null)
  useEffect(() => {
    if (!target) return
    setSelection(target.pageId)
    setWidgetIds(target.widgetId ? [target.widgetId] : [])
    if (target.orientation) setOrientation(target.orientation)
  }, [target])

  const pages = orderedPages(configuration)
  const picked = !readOnly && widgetIds[0] ? findWidget(configuration, widgetIds[0]) : undefined
  const selected = picked?.page ?? pages.find(page => page.id === selection)
  const profile = configuration.profiles[orientation]
  const defaultSize = footprints.find(size => size.cols === 2 && size.rows === 2) ?? footprints[0] ?? lightFootprint
  const sizes = [defaultSize, ...footprints.filter(size => size !== defaultSize)]
  const full = configuration.pages.reduce((sum, page) => sum + page.widgets.length, 0) >= 100

  function selectPage(id?: string) {
    setSelection(id)
    setWidgetIds([])
  }

  function addLight(copy?: DraftWidget) {
    if (!lightId || !pages.length || full) return
    const id = crypto.randomUUID()
    const widget = copy ? { ...structuredClone(copy), id } :
      { id, definitionId: lightId, settings: { label: "Light" }, bindings: { light: null } }
    commit(insertWidget(draft, selected?.id ?? pages[0]!.id, widget, sizes))
    setWidgetIds([id])
    setPicker(false)
  }

  function move(moves: WidgetMove[]) {
    const error = placementIssue(configuration, orientation, moves)
    setReason(error ?? "")
    if (!error && moves.length) commit(moveWidgets(draft, orientation, moves))
  }

  function shortcut(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement
    if (readOnly || !wide || picker || editPage || target.closest("input,textarea,select,[contenteditable], [role=menu], [role=dialog]")) return
    const modifier = event.metaKey || event.ctrlKey
    if (modifier && event.key.toLowerCase() === "z") {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
      return
    }
    if (!picked) return
    if (event.key === "Escape") {
      selectPage(picked.page.id)
      return
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault()
      commit(removeWidgets(draft, widgetIds))
      selectPage(picked.page.id)
      return
    }
    if (modifier && event.key.toLowerCase() === "d") {
      event.preventDefault()
      addLight(picked.widget)
      return
    }
    const strides: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const stride = strides[event.key]
    if (!stride || modifier || target.closest("button")) return
    event.preventDefault()
    move(widgetIds.flatMap(id => {
      const current = findWidget(configuration, id)
      const placement = current && findPlacement(current.page, orientation, id)
      return current && placement ? [{ id, target: { pageId: current.page.id, placement: {
        ...placement, col: placement.col + stride[0], row: placement.row + stride[1],
      } } }] : []
    }))
  }

  const change = (next: V1Configuration) => {
    if (next !== configuration) commit({ ...draft, configuration: next })
  }
  const pageActions = (page: EditorPage, index: number, total: number) => readOnly ? null : <ActionMenu label={`Actions for ${page.name}`}>
    <MenuItem onClick={() => setEditPage({ id: page.id, name: page.name })}>Rename…</MenuItem>
    <MenuItem disabled={configuration.homePageId === page.id} onClick={() => change({ ...configuration, homePageId: page.id })}>Set as Home</MenuItem>
    <MenuItem disabled={index === 0} onClick={() => change(reorderPage(configuration, page.id, -1))}>Move earlier</MenuItem>
    <MenuItem disabled={index >= total - 1} onClick={() => change(reorderPage(configuration, page.id, 1))}>Move later</MenuItem>
  </ActionMenu>

  function savePage(event: FormEvent) {
    event.preventDefault()
    const name = editPage?.name.trim()
    if (!name || !editPage) return
    if (editPage.id) {
      const id = editPage.id
      change({ ...configuration, pages: configuration.pages.map(page => page.id === id ? { ...page, name } : page) })
    } else {
      const id = crypto.randomUUID()
      change(addPage(configuration, id, name))
      selectPage(id)
    }
    setEditPage(null)
  }

  return <main onKeyDown={shortcut} className="editor-workspace flex min-h-dvh flex-col bg-haku-canvas text-haku-primary">
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-haku-divider-subtle bg-shell px-4">
      <Brand label="Haku" />
      <h1 className="min-w-0 flex-1 truncate border-s ps-4 text-sm font-medium">{name}</h1>
      {header}
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-haku-divider-subtle px-4 py-2.5">
      <OrientationSwitch value={orientation} available={orientations.filter(item => configuration.profiles[item])} onChange={setOrientation} />
      {controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
    </div>
    {notices && <div className="empty:hidden grid gap-2 px-4 py-2">{notices}</div>}
    {!readOnly && wide && missingLayouts(configuration).length > 0 && <div className="px-4 py-2">
      <Alert variant="warning">Some pages are missing an enabled orientation.
        <Button variant="outline" size="sm" onClick={() => commit(generateMissingLayouts(draft, defaultSize))}>Generate missing layouts</Button>
      </Alert>
    </div>}
    {wide ? <div className="flex h-[max(36rem,calc(100dvh-7rem))] min-h-0">
      <ReactFlowProvider>
        <EditorCanvas configuration={configuration} orientation={orientation} selected={selected?.id}
          onSelect={selectPage} actions={pageActions} hand={hand}
          selectedWidgets={widgetIds} onSelectWidgets={setWidgetIds} onMoveWidgets={move} parking={draft.parking} resources={resources} footprints={footprints} readOnly={readOnly} lightId={lightId}
          toolbar={
          <div className="absolute z-10 bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border bg-popover p-1 shadow-md">
            {lightId && !readOnly && <Button variant="jade" size="sm" disabled={full || !pages.length}
              onClick={() => setPicker(true)}><StudioIcon icon={Add01Icon} />Add widget</Button>}
            {!readOnly && <Button variant="outline" size="sm" disabled={configuration.pages.length >= 32}
              onClick={() => setEditPage({ name: "" })}><StudioIcon icon={Add01Icon} />Add page</Button>}
            <Button variant="ghost" size="icon-sm" aria-label="Select" aria-pressed={!hand} onClick={() => setHand(false)}><StudioIcon icon={Mouse21Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Pan" aria-pressed={hand} onClick={() => setHand(true)}><StudioIcon icon={CursorMove01Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={readOnly || !before.length} onClick={undo}><StudioIcon icon={Undo02Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={readOnly || !after.length} onClick={redo}><StudioIcon icon={Redo02Icon} /></Button>
            <EditorZoom />
          </div>} />
      </ReactFlowProvider>
      <aside aria-label={picked ? "Widget inspector" : "Page inspector"} className="w-64 shrink-0 overflow-y-auto border-s border-haku-divider-subtle bg-shell p-4">
        {picked ? <>
          <Button className="mb-3" variant="ghost" size="sm" onClick={() => selectPage(picked.page.id)}>Back to pages</Button>
          {widgetIds.length > 1 && <p className="mb-2 text-xs text-haku-secondary">{widgetIds.length} widgets selected</p>}
          <WidgetInspector key={picked.widget.id}
            widget={picked.widget} page={picked.page} pages={pages}
            placement={findPlacement(picked.page, orientation, picked.widget.id)} resources={resources} footprints={footprints}
            onEdit={widget => change({ ...configuration, pages: configuration.pages.map(page => page.id === picked.page.id
              ? { ...page, widgets: page.widgets.map(item => item.id === widget.id ? widget : item) } : page) })}
            onMove={target => move([{ id: picked.widget.id, target }])}
            onPlace={(pageId, size) => {
              if (!profile) return
              const page = pages.find(item => item.id === pageId)
              const occupied = page?.layouts[orientation]?.placements.filter(item => item.instanceId !== picked.widget.id) ?? []
              const placement = firstFree(profile, occupied, picked.widget.id, size)
              if (placement) move([{ id: picked.widget.id, target: { pageId, placement } }])
              else setReason("No free space for that footprint.")
            }}
            onUnplace={() => move([{ id: picked.widget.id, target: { parking: defaultParking(configuration, picked.page.id, orientation, picked.page.widgets.indexOf(picked.widget)) } }])}
            onDuplicate={() => addLight(picked.widget)}
            onRemove={() => { commit(removeWidgets(draft, widgetIds)); selectPage(picked.page.id) }} />
        </> : <>
        <h2 className="wrap-anywhere text-lg">{selected?.name ?? "Pages"}</h2>
        <div role="group" aria-label="Pages" className="mt-4 grid gap-1">{pages.map(page => <Button key={page.id} variant={page.id === selection ? "secondary" : "ghost"}
          className="justify-start overflow-hidden" onClick={() => selectPage(page.id)}><span className="truncate">{page.name}</span>
          {page.id === configuration.homePageId && <span className="ms-auto text-xs">Home</span>}</Button>)}</div>
        {selected && selected.widgets.map(widget => <Button key={widget.id} className="mt-2 w-full justify-start overflow-hidden"
          variant="outline" onClick={() => setWidgetIds([widget.id])}>
          <span className="truncate">{widgetName(widget)}</span>
          {!findPlacement(selected, orientation, widget.id) && <span className="ms-auto text-xs text-haku-secondary">Unplaced</span>}
        </Button>)}
        </>}
      </aside>
    </div> : <section className="grid gap-4 p-4">
      <p className="text-sm text-haku-secondary">Open on a larger screen to edit.</p>
      <label className="grid gap-1 text-sm">Page
        <select aria-label="Page" className="rounded-md border bg-background p-2" value={selected?.id ?? ""}
          onChange={event => setSelection(event.target.value)}>{pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}</select>
      </label>
      {(selected ?? pages[0]) && profile && <div className="editor-small-preview" style={{ aspectRatio: `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
        <div style={{ "--editor-width": profile.widthCssPx, "--editor-height": profile.heightCssPx } as React.CSSProperties}>
          <DisplaySurface><DisplayGrid page={(selected ?? pages[0])!} profile={profile} layout={(selected ?? pages[0])!.layouts[orientation]}
            renderWidget={(widget, rows) => lightId && lightId !== widget.definitionId ? <div className="editor-unsupported">{widgetName(widget)}</div> : <LightWidget widget={widget} rows={rows}
              state={lightPreviewState(widget, resources.find(item => item.id === widget.bindings.light))} />} /></DisplaySurface>
        </div>
      </div>}
    </section>}
    {reason && <div role="status" className="fixed bottom-6 left-4 z-30 max-w-80 rounded-lg border bg-popover p-3 text-sm shadow-md">
      {reason}<Button className="ms-2" size="sm" variant="ghost" onClick={() => setReason("")}>Dismiss</Button>
    </div>}
    <Dialog open={picker} onOpenChange={setPicker}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Add widget</DialogTitle>
          <DialogDescription>Choose a widget for {selected?.name ?? pages[0]?.name}.</DialogDescription>
          <div className="h-32 max-w-[10rem] editor-light-preview">
            <DisplaySurface><LightWidget rows={2} widget={{ id: "preview", definitionId: lightId ?? "", settings: { label: "Light" }, bindings: {} }} /></DisplaySurface>
          </div>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <Button variant="jade" onClick={() => addLight()}>Add Light</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
    <Dialog open={Boolean(editPage)} onOpenChange={open => { if (!open) setEditPage(null) }}>
      {editPage && <DialogPopup showCloseButton={false}>
        <form onSubmit={savePage}>
          <DialogHeader>
            <DialogTitle>{editPage.id ? "Rename page" : "Add page"}</DialogTitle>
            <DialogDescription>{editPage.id ? "Change the name shown in Studio and on the display." : "Create a Grid page for this display."}</DialogDescription>
            <label className="grid gap-1 text-sm">Page name<Input required maxLength={120} value={editPage.name}
              onChange={event => setEditPage({ ...editPage, name: event.target.value })} /></label>
          </DialogHeader>
          <DialogFooter><DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
            <Button type="submit" variant="jade" disabled={!editPage.name.trim()}>{editPage.id ? "Save name" : "Add page"}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>}
    </Dialog>
  </main>
}

function OrientationSwitch({ value, available, onChange }: {
  value: Orientation; available: Orientation[]; onChange: (orientation: Orientation) => void
}) {
  if (available.length < 2) return <span className="px-2 py-1 text-sm text-haku-secondary">{orientationLabel[value]}</span>
  return <SegmentedControl role="group" aria-label="Orientation">
    {available.map(item => <SegmentedControlItem key={item} className="text-haku-secondary" aria-pressed={value === item}
      data-pressed={value === item || undefined} onClick={() => onChange(item)}>{orientationLabel[item]}</SegmentedControlItem>)}
  </SegmentedControl>
}
