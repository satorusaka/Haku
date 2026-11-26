import { useState, type FormEvent, type ReactNode } from "react"
import { ReactFlowProvider } from "@xyflow/react"
import type { Orientation, V1Configuration } from "@haku/contracts"
import { DisplayGrid, DisplaySurface, LightWidget } from "@haku/renderer-react"
import { useStore } from "zustand"
import { Add01Icon, Mouse21Icon, CursorMove01Icon, Undo02Icon, Redo02Icon } from "@hugeicons/core-free-icons"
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
import { addPage, orientationLabel, reorderPage, type EditorDraft, type EditorPage } from "./model"
import { createEditorStore } from "./store"

const orientations = ["landscape", "portrait"] as const

export function EditorWorkspace({ name, initial, header }: { name: string; initial: EditorDraft; header?: ReactNode }) {
  const [store] = useState(() => createEditorStore(initial))
  const { draft, before, after, undo, redo, commit } = useStore(store)
  const { configuration } = draft
  const wide = useMediaQuery("(min-width: 1024px)")
  const [selection, setSelection] = useState<string | undefined>(configuration.homePageId ?? undefined)
  const [orientation, setOrientation] = useState(initial.configuration.defaultOrientation)
  const [hand, setHand] = useState(false)
  const [editPage, setEditPage] = useState<{ id?: string; name: string } | null>(null)
  const pages = orderedPages(configuration)
  const selected = pages.find(page => page.id === selection)
  const profile = configuration.profiles[orientation]
  const change = (next: V1Configuration) => {
    if (next !== configuration) commit({ ...draft, configuration: next })
  }
  const pageActions = (page: EditorPage, index: number, total: number) => <ActionMenu label={`Actions for ${page.name}`}>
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
      setSelection(id)
    }
    setEditPage(null)
  }

  return <main className="editor-workspace flex min-h-dvh flex-col bg-haku-canvas text-haku-primary">
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-haku-divider-subtle bg-shell px-4">
      <Brand label="Haku" />
      <h1 className="min-w-0 flex-1 truncate border-s ps-4 text-sm font-medium">{name}</h1>
      {header}
    </header>
    <div className="flex justify-between gap-2 border-b border-haku-divider-subtle px-4 py-2.5">
      <OrientationSwitch value={orientation} available={orientations.filter(item => configuration.profiles[item])} onChange={setOrientation} />
    </div>
    {wide ? <div className="flex h-[max(36rem,calc(100dvh-7rem))] min-h-0">
      <ReactFlowProvider>
        <EditorCanvas configuration={configuration} orientation={orientation} selected={selected?.id}
          onSelect={setSelection} actions={pageActions} hand={hand} toolbar={
          <div className="absolute z-10 bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl border bg-popover p-1 shadow-md">
            <Button variant="outline" size="sm" disabled={configuration.pages.length >= 32}
              onClick={() => setEditPage({ name: "" })}><StudioIcon icon={Add01Icon} />Add page</Button>
            <Button variant="ghost" size="icon-sm" aria-label="Select" aria-pressed={!hand} onClick={() => setHand(false)}><StudioIcon icon={Mouse21Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Pan" aria-pressed={hand} onClick={() => setHand(true)}><StudioIcon icon={CursorMove01Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!before.length} onClick={undo}><StudioIcon icon={Undo02Icon} /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!after.length} onClick={redo}><StudioIcon icon={Redo02Icon} /></Button>
            <EditorZoom />
          </div>} />
      </ReactFlowProvider>
      <aside aria-label="Page inspector" className="w-64 shrink-0 border-s border-haku-divider-subtle bg-shell p-4">
        <h2 className="wrap-anywhere text-lg">{selected?.name ?? "Pages"}</h2>
        <div className="mt-4 grid gap-1">{pages.map(page => <Button key={page.id} variant={page.id === selection ? "secondary" : "ghost"}
          className="justify-start overflow-hidden" onClick={() => setSelection(page.id)}><span className="truncate">{page.name}</span>
          {page.id === configuration.homePageId && <span className="ms-auto text-xs">Home</span>}</Button>)}</div>
      </aside>
    </div> : <section className="grid gap-4 p-4">
      <p className="text-sm text-haku-secondary">Open on a larger screen to edit.</p>
      <label className="grid gap-1 text-sm">Page
        <select aria-label="Page" className="rounded-md border bg-background p-2" value={selected?.id ?? ""}
          onChange={event => setSelection(event.target.value)}>{pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}</select>
      </label>
      {selected && profile && <div className="editor-small-preview" style={{ aspectRatio: `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
        <div style={{ "--editor-width": profile.widthCssPx, "--editor-height": profile.heightCssPx } as React.CSSProperties}>
          <DisplaySurface><DisplayGrid page={selected} profile={profile} layout={selected.layouts[orientation]}
            renderWidget={(widget, rows) => <LightWidget widget={widget} rows={rows} />} /></DisplaySurface>
        </div>
      </div>}
    </section>}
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
