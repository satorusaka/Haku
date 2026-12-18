import type { DisplayStyle } from "@haku/renderer-react"
import { Fragment, useCallback, useEffect, useState, type KeyboardEvent, type FormEvent, type ReactNode } from "react"
import { ReactFlowProvider } from "@xyflow/react"
import { pageProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import { useStore } from "zustand"
import { loadIconCatalog } from "./settings/icon-catalog"
import { Link } from "react-router"
import { Add01Icon, ArrowLeft02Icon, ArrowMoveUpRightIcon, ArrowRight02Icon, ClipboardPasteIcon, Copy01Icon, Copy02Icon, DashboardSquareRemoveIcon, DashboardSquareAddIcon, Delete02Icon, Home01Icon, Layers01Icon, MagicWand01Icon, PencilEdit02Icon, Redo02Icon, Settings02Icon, Undo02Icon } from "@hugeicons/core-free-icons"
import { Alert } from "@/components/ui/alert"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { ActionMenu } from "@/components/haku/action-menu"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { MenuItem, MenuSeparator, MenuShortcut } from "@/components/ui/menu"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToastProvider, toastManager } from "@/components/ui/toast"
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@/components/ui/toolbar"
import { orderedPages } from "@/features/displays/page-order"
import { Brand, ShellBrand, ShellHeader, ShellHeaderActions } from "@/shell/app-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import { EditorCanvas, EditorZoom, shortcutKeys, shortcutLabel, type EditorMenuEntry } from "./canvas"
import { copyWidgets, pasteWidgets, setCopiedWidgets, useCopiedWidgets } from "./clipboard"
import { arrangeUnplaced, nextPageName, type ArrangeLeft } from "./arrange"
import { addCoverPage, addFullPage, addPage, holdsWidgets, orientationLabel, widgetPageFor, removePage, reorderPage, type DraftWidget, type EditorDraft, type EditorPage } from "./model"
import type { ReviewTarget } from "./publish-review"
import { createEditorStore } from "./store"
import { findPlacement, findWidget, firstFree, generateMissingLayouts, insertWidget, lightFootprint, missingLayouts, moveWidgets, nextParkingSpot, parkedFootprint, placementIssue, removeWidgets, type Footprint, type WidgetMove } from "./placement"
import { fullPageWidgetHasFields, WidgetInspector, type BindableLight } from "./widget-inspector"
import { footprintsFor, needsSetup, presentedInput, newWidget, placementSizes, unplacedSize, unplacedSpots, type WidgetCatalog } from "./catalog"
import { WidgetPicker, type WidgetChoice } from "./widget-picker"
import { PagePicker, type PageChoice } from "./page-picker"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { ScreenNeeded } from "./screen-inspector"
import { needsScreen } from "./screen"
import { DisplayInspector, PageInspector, type DisplaySettingsEntry } from "./inspectors"
import { FullPageInspector } from "./full-page/full-page-inspector"
import { PhonePreview } from "./phone-preview"

const orientations = ["landscape", "portrait"] as const

/** Why Auto arrange left widgets in Unplaced, for its toast. */
function arrangeLeftReason(left: ArrangeLeft[]) {
  const count = (reason: ArrangeLeft["reason"]) => left.filter(item => item.reason === reason).length
  const them = (n: number) => n === 1 ? "1 widget" : `${n} widgets`
  return [
    count("tooBig") && `${them(count("tooBig"))} ${count("tooBig") === 1 ? "is" : "are"} too big for a page at this zoom.`,
    count("pageLimit") && `A display holds at most 32 pages.`,
    count("ownPageFull") && `${them(count("ownPageFull"))} placed in the other orientation ${count("ownPageFull") === 1 ? "has" : "have"} no room on ${count("ownPageFull") === 1 ? "its" : "their"} own page.`,
  ].filter(Boolean).join(" ")
}

export function EditorWorkspace({ name, initial, store: suppliedStore, header, controls, notices, feedback, pagesLink, target, catalog, resources = [], readOnly = false, viewConfiguration, editorLink, narrowShell, narrowStatus, saveState, copyTargets = [], onCopyPage, reportedScreen, displaySettings, displayStyle }: {
  name: string; initial: EditorDraft; store?: ReturnType<typeof createEditorStore>; header?: ReactNode; controls?: ReactNode; notices?: ReactNode;
  /** Installed widgets that can be added, previewed and configured. */
  catalog: WidgetCatalog;
  readOnly?: boolean; viewConfiguration?: V1Configuration; target?: ReviewTarget;
  resources?: readonly BindableLight[];
  editorLink?: string; feedback?: ReactNode; pagesLink?: string;
  /** Wraps the phone layout in the Studio shell (Haku Flows N7) instead of the editor's own header. */
  narrowShell?: (content: ReactNode) => ReactNode
  /** The phone status line, such as "Draft · 3 unpublished changes", and its version toggle. */
  narrowStatus?: ReactNode
  /** Save status shown after the display name in the top bar, such as "Unsaved changes". */
  saveState?: ReactNode
  /** Other displays a page can be copied to, and the action that adds the copy to that display's draft. */
  copyTargets?: { id: string; name: string }[]
  onCopyPage?: (page: EditorPage, targetId: string) => Promise<void>
  /** The screen the paired display last reported, offered as a screen size. */
  reportedScreen?: { widthCssPx: number; heightCssPx: number } | null
  displaySettings?: DisplaySettingsEntry
  /** The display's settings, so the canvas previews pages as the display shows them. */
  displayStyle?: Omit<DisplayStyle, "cellPitch">
}) {
  const [store] = useState(() => suppliedStore ?? createEditorStore(initial))
  const { draft, before, after, undo, redo, commit } = useStore(store)
  const configuration = viewConfiguration ?? draft.configuration
  const wide = useMediaQuery("(min-width: 1024px)")
  const [selection, setSelection] = useState<string | undefined>()
  const [focusPage, setFocusPage] = useState<{ id: string }>()
  const [focusWidget, setFocusWidget] = useState<{ id: string }>()
  const [requestedOrientation, setOrientation] = useState(initial.configuration.defaultOrientation)
  const orientation = configuration.profiles[requestedOrientation] ? requestedOrientation : configuration.defaultOrientation
  const [widgetIds, setWidgetIds] = useState<string[]>([])
  const [picker, setPicker] = useState(false)
  const [pagePicker, setPagePicker] = useState(false)
  const [editName, setEditName] = useState<{ id: string; token: number }>()
  const [copying, setCopying] = useState<{ page: EditorPage; targetId: string | null; busy: boolean; error?: string } | null>(null)
  const [chromeRef, chrome] = useElementHeight<HTMLDivElement>()
  const copied = useCopiedWidgets()
  // Previews draw any Material Symbol an Owner picked, not only the bundled ones (HAK-299).
  useEffect(() => { void loadIconCatalog() }, [])
  useEffect(() => {
    if (!target) return
    setSelection(target.pageId)
    setFocusPage({ id: target.pageId })
    setWidgetIds(target.widgetId ? [target.widgetId] : [])
    if (target.orientation) setOrientation(target.orientation)
  }, [target])

  const pages = orderedPages(configuration)
  const rotationCount = pages.filter(page => !page.cover).length
  const picked = !readOnly && widgetIds[0] ? findWidget(configuration, widgetIds[0]) : undefined
  const selected = picked?.page ?? pages.find(page => page.id === selection)
  // Where Add widget and Paste put widgets: the selected page, unless it's a Full Page or cover page (undefined: a new page).
  const widgetTarget = widgetPageFor(configuration, selected?.id)
  const profile = configuration.profiles[orientation]
  // A Full Page (or cover) page and its one widget share an inspector, whichever of the two is picked.
  const fullPageOf = !readOnly && selected?.fullPage && (!picked || picked.widget.id === selected.fullPage.instanceId)
    ? (() => { const widget = selected.widgets.find(item => item.id === selected.fullPage!.instanceId); return widget ? { page: selected, widget } : undefined })()
    : undefined
  const screenNeeded = needsScreen(configuration)
  const full = configuration.pages.reduce((sum, page) => sum + page.widgets.length, 0) >= 100
  const unplaced = pages.reduce((total, page) => {
    if (page.fullPage) return total
    const placed = new Set(page.layouts[orientation]?.placements.map(item => item.instanceId))
    return total + page.widgets.filter(widget => !placed.has(widget.id)).length
  }, 0)
  // Widgets not ready to publish: an input still needs a resource.
  const unready = readOnly ? [] : pages.flatMap(page => page.widgets.filter(widget => needsSetup(widget, catalog.get(widget.definitionId), resources, presentedInput(page, widget, catalog.get(widget.definitionId)))))
  const sizeOf = (widget: DraftWidget, direction: Orientation) => unplacedSize(catalog, draft.parking, direction, widget)

  function selectPage(id?: string) {
    setFocusWidget(undefined)
    setSelection(id)
    setWidgetIds([])
    setFocusPage(undefined)
  }

  function revealPage(id: string) {
    selectPage(id)
    setFocusPage({ id })
  }

  /** Adds widgets to a page, each in its first free spot; any that don't fit land in Unplaced. */
  function addWidgets(widgets: DraftWidget[], pageId = selected?.id ?? pages[0]?.id, preferred: Partial<Record<Orientation, Footprint>> = {}) {
    if (!pageId || !widgets.length) return
    let next = draft
    const room = Math.max(0, 100 - configuration.pages.reduce((sum, page) => sum + page.widgets.length, 0))
    for (const widget of widgets.slice(0, room)) next = insertWidget(next, pageId, widget, placementSizes(catalog.get(widget.definitionId)), preferred, sizeOf)
    if (next === draft) return
    commit(next)
    setWidgetIds(widgets.slice(0, room).map(widget => widget.id))
    setPicker(false)
  }

  /** Adds the picker's choices, each at the size picked in both orientations; one with no room goes to Unplaced at that size. */
  /** A new grid page's name: the next free "Page n". */
  function newPageName() {
    const names = new Set(configuration.pages.map(page => page.name))
    let number = configuration.pages.length + 1
    while (names.has(`Page ${number}`)) number++
    return `Page ${number}`
  }

  /**
   * Widgets only go on grid pages: with a Full Page or cover page picked they go on the nearest grid page, or on a new
   * one after it when the display has none.
   */
  function addChoices(choices: WidgetChoice[]) {
    if (!choices.length) return
    let next = draft
    let pageId = widgetTarget?.id
    if (!pageId) {
      if (configuration.pages.length >= 32) return
      pageId = crypto.randomUUID()
      next = { ...draft, configuration: addPage(configuration, pageId, newPageName(), selected && !selected.cover ? selected.id : undefined) }
    }
    const target = pageId
    const room = Math.max(0, 100 - configuration.pages.reduce((sum, page) => sum + page.widgets.length, 0))
    const widgets = choices.slice(0, room).map(({ entry, size }) => {
      const widget = newWidget(entry)
      next = insertWidget(next, target, widget, placementSizes(entry), { landscape: size, portrait: size }, sizeOf)
      return widget
    })
    if (next === draft) return
    commit(next)
    setSelection(target)
    setWidgetIds(widgets.map(widget => widget.id))
    if (target !== selected?.id) setFocusPage({ id: target })
    setPicker(false)
  }

  /**
   * Adds the page picker's choice (doc 35): a grid page or a Full Page page straight after the selected page, or the
   * cover for an event, replacing the display's cover for it. The new page is selected, so its inspector opens.
   */
  function addPageChoice(choice: PageChoice) {
    if (choice.type === "grid") return addPageNow()
    const id = crypto.randomUUID()
    const after = selected && !selected.cover ? selected.id : undefined
    const widget = newWidget(choice.entry)
    if (choice.type === "cover") {
      if (!configuration.pages.some(page => page.cover === choice.kind) && configuration.pages.length >= 32) return
      change(addCoverPage(configuration, id, choice.kind, widget))
    } else {
      if (configuration.pages.length >= 32) return
      change(addFullPage(configuration, id, choice.entry.title, widget, after))
    }
    revealPage(id)
  }

  /** Copies a widget onto its page with the same footprint in each orientation as the original. */
  function duplicate(copy: DraftWidget, pageId?: string) {
    const page = configuration.pages.find(item => item.widgets.some(widget => widget.id === copy.id))
    const preferred = Object.fromEntries((["landscape", "portrait"] as const).flatMap(direction => {
      const placement = page && findPlacement(page, direction, copy.id)
      return placement ? [[direction, { cols: placement.cols, rows: placement.rows }]] : []
    })) as Partial<Record<Orientation, Footprint>>
    addWidgets([{ ...structuredClone(copy), id: crypto.randomUUID() }], pageId ?? page?.id, preferred)
  }

  /** Copies the widgets to the Studio's widget clipboard, at the size each has now. */
  function copy(ids: string[]) {
    const widgets = copyWidgets(draft, ids)
    if (!widgets.length) return
    setCopiedWidgets(widgets)
    toastManager.add({ type: "info", title: widgets.length === 1 ? "Widget copied" : `${widgets.length} widgets copied` })
  }

  /** Pastes the copied widgets onto a page, at their copied sizes; one with no room goes to Unplaced. */
  function paste(pageId = widgetTarget?.id) {
    if (!pageId || !copied.length || full) return
    const usable = copied.filter(item => catalog.has(item.widget.definitionId))
    const room = Math.max(0, 100 - configuration.pages.reduce((sum, page) => sum + page.widgets.length, 0))
    const result = pasteWidgets(draft, pageId, usable.slice(0, room), widget => placementSizes(catalog.get(widget.definitionId)), sizeOf)
    if (!result.ids.length) {
      toastManager.add({ id: "editor-paste", type: "error", title: "Can't paste", description: copied.length === 1
        ? "That widget isn't installed for this display." : "Those widgets aren't installed for this display." })
      return
    }
    commit(result.draft)
    setWidgetIds(result.ids)
    const left = copied.length - result.ids.length
    if (left > 0) toastManager.add({ type: "warning", title: `${result.ids.length} of ${copied.length} widgets pasted`,
      description: room < usable.length ? "A display holds at most 100 widgets." : "Some widgets aren't installed for this display." })
  }

  function move(moves: WidgetMove[]) {
    const error = placementIssue(configuration, orientation, moves)
    if (error) showPlacementIssue(error)
    else if (moves.length) commit(moveWidgets(draft, orientation, moves))
  }

  function shortcut(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement
    if (readOnly || !wide || picker || target.closest("input,textarea,select,[contenteditable], [role=menu], [role=dialog]")) return
    const modifier = event.metaKey || event.ctrlKey
    if (modifier && event.key.toLowerCase() === "z") {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
      return
    }
    if (modifier && event.key.toLowerCase() === "v" && !event.shiftKey && !event.altKey) {
      event.preventDefault()
      paste()
      return
    }
    if (!picked) return
    if (modifier && event.key.toLowerCase() === "c" && !event.shiftKey && !event.altKey) {
      if (window.getSelection()?.toString()) return
      event.preventDefault()
      copy(widgetIds)
      return
    }
    if (event.key === "Escape") {
      selectPage(picked.page.id)
      return
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault()
      commit(removeWidgets(draft, widgetIds))
      // A Full Page widget takes its page with it (unless it was the last page).
      selectPage(picked.page.fullPage?.instanceId === picked.widget.id ? undefined : picked.page.id)
      return
    }
    if (modifier && event.key.toLowerCase() === "d") {
      event.preventDefault()
      duplicate(picked.widget)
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
  /** Undo and Redo, first in every right-click menu; the next entry starts after a separator. */
  const history: EditorMenuEntry[] = readOnly ? [] : [
    { label: "Undo", icon: Undo02Icon, disabled: !before.length, shortcut: "Z", onSelect: undo },
    { label: "Redo", icon: Redo02Icon, disabled: !after.length, shortcut: "Shift+Z", onSelect: redo },
  ]
  const withHistory = (entries: EditorMenuEntry[]): EditorMenuEntry[] => entries.length && history.length
    ? [...history, { ...entries[0]!, separatorBefore: true }, ...entries.slice(1)] : entries
  const pasteLabel = copied.length > 1 ? `Paste ${copied.length} widgets` : "Paste"
  const pageMenu = (page: EditorPage, index: number, _total: number): EditorMenuEntry[] => readOnly ? [] : page.cover ? [
    // A cover page shows only for its event: no Home, order or pasting (HAK-326).
    { label: "Rename", icon: PencilEdit02Icon, onSelect: () => setEditName({ id: page.id, token: Date.now() }) },
    ...(onCopyPage && copyTargets.length ? [{ label: "Copy to display…", icon: Copy01Icon, separatorBefore: true,
      onSelect: () => setCopying({ page, targetId: copyTargets.length === 1 ? copyTargets[0]!.id : null, busy: false }) }] : []),
    { label: "Delete cover", icon: Delete02Icon, destructive: true, separatorBefore: true, onSelect: () => deletePage(page) },
  ] : [
    { label: "Rename", icon: PencilEdit02Icon, onSelect: () => setEditName({ id: page.id, token: Date.now() }) },
    { label: "Set as Home", icon: Home01Icon, disabled: configuration.homePageId === page.id, onSelect: () => change({ ...configuration, homePageId: page.id }) },
    // A Full Page page holds only its own widget, so nothing pastes onto it.
    ...(holdsWidgets(page) ? [{ label: pasteLabel, icon: ClipboardPasteIcon, separatorBefore: true, disabled: !copied.length || full, shortcut: "V", onSelect: () => paste(page.id) }] : []),
    { label: "Move earlier", icon: ArrowLeft02Icon, separatorBefore: true, disabled: index === 0, onSelect: () => change(reorderPage(configuration, page.id, -1)) },
    { label: "Move later", icon: ArrowRight02Icon, disabled: index >= rotationCount - 1, onSelect: () => change(reorderPage(configuration, page.id, 1)) },
    ...(onCopyPage && copyTargets.length ? [{ label: "Copy to display…", icon: Copy01Icon, separatorBefore: true,
      onSelect: () => setCopying({ page, targetId: copyTargets.length === 1 ? copyTargets[0]!.id : null, busy: false }) }] : []),
    { label: "Delete page", icon: Delete02Icon, destructive: true, separatorBefore: true, disabled: rotationCount < 2,
      onSelect: () => deletePage(page) },
  ]
  /** Deletes a page; its Unplaced widgets stay where they are drawn, on the page that takes its place. */
  function deletePage(page: EditorPage) {
    const spots = orientations.filter(direction => configuration.profiles[direction]).flatMap(direction => {
      const size = (id: string) => draft.parking.find(item => item.orientation === direction && item.instanceId === id)
      return [...unplacedSpots(configuration, draft.parking, page, direction, catalog)].map(([instanceId, point]) => {
        const widget = page.widgets.find(item => item.id === instanceId)!
        const { cols, rows } = size(instanceId) ?? sizeOf(widget, direction)
        return { instanceId, orientation: direction, ...point, cols, rows }
      })
    })
    const next = removePage(draft, page.id, spots)
    const kept = next.configuration.pages.reduce((sum, item) => sum + item.widgets.length, 0)
      - (configuration.pages.reduce((sum, item) => sum + item.widgets.length, 0) - page.widgets.length)
    commit(next)
    selectPage()
    if (kept > 0) toastManager.add({ type: "info", title: `${page.name} deleted`,
      description: `${kept} unplaced ${kept === 1 ? "widget stays" : "widgets stay"} in Unplaced. Undo brings the page back.` })
  }
  const pageActions = (page: EditorPage, index: number, total: number) => readOnly ? null : <ActionMenu variant="ghost" label={`Actions for ${page.name}`}>
    {pageMenu(page, index, total).map(entry => <Fragment key={entry.label}>
      {entry.separatorBefore && <MenuSeparator />}
      <MenuItem disabled={entry.disabled} variant={entry.destructive ? "destructive" : "default"} onClick={entry.onSelect}
        aria-keyshortcuts={entry.shortcut && shortcutKeys(entry.shortcut)}>
        {entry.icon && <StudioIcon icon={entry.icon} />}{entry.label}{entry.shortcut && <MenuShortcut aria-hidden>{shortcutLabel(entry.shortcut)}</MenuShortcut>}
      </MenuItem>
    </Fragment>)}
  </ActionMenu>

  /** Takes a widget off its page to the spot after the page's other unplaced widgets, at the size it had. */
  function unplace(id: string) {
    const found = findWidget(configuration, id)
    const placement = found && findPlacement(found.page, orientation, id)
    if (!found || !placement) return
    move([{ id, target: { parking: nextParkingSpot(draft, found.page, orientation, placement, widget => sizeOf(widget, orientation)) } }])
  }

  /** Places widgets on another page, each at its size in the first free spot. Leaves them where they are when one doesn't fit. */
  function moveToPage(ids: string[], pageId: string) {
    const page = pages.find(item => item.id === pageId)
    const grid = page && pageProfile(configuration, page, orientation)
    if (!page || !grid) return
    const occupied = page.layouts[orientation]?.placements.filter(item => !ids.includes(item.instanceId)) ?? []
    const moves: WidgetMove[] = []
    for (const id of ids) {
      const found = findWidget(configuration, id)
      if (!found) continue
      const { cols, rows } = findPlacement(found.page, orientation, id) ?? sizeOf(found.widget, orientation)
      const placement = firstFree(grid, occupied, id, { cols, rows })
      if (!placement) { showPlacementIssue(ids.length > 1 ? `Not enough free space on ${page.name}.` : "No free space for that size."); return }
      occupied.push(placement)
      moves.push({ id, target: { pageId, placement } })
    }
    if (moves.length) move(moves)
  }

  const widgetMenu = (id: string): EditorMenuEntry[] => {
    const found = readOnly ? undefined : findWidget(configuration, id)
    if (!found) return []
    const targets = widgetIds.includes(id) ? widgetIds : [id]
    // Pages other than the one every target is already on.
    const homes = new Set(targets.map(target => findWidget(configuration, target)?.page.id))
    const destinations = pages.filter(page => !(homes.size === 1 && homes.has(page.id)) && !page.fullPage)
    // A Full Page widget is its page: removing it deletes the page, as the page's own menu does.
    if (found.page.fullPage?.instanceId === id) return [{ label: found.page.cover ? "Delete cover" : "Delete page", icon: Delete02Icon, destructive: true,
      onSelect: () => { commit(removeWidgets(draft, [id])); selectPage() } }]
    return [
      ...(findPlacement(found.page, orientation, id) ? [{ label: "Unplace", icon: DashboardSquareRemoveIcon, onSelect: () => unplace(id) }] : []),
      ...(destinations.length ? [{ label: "Move to page", icon: ArrowMoveUpRightIcon,
        items: destinations.map(page => ({ label: page.name, onSelect: () => moveToPage(targets, page.id) })) }] : []),
      { label: targets.length > 1 ? `Copy ${targets.length} widgets` : "Copy", icon: Copy01Icon, shortcut: "C", onSelect: () => copy(targets) },
      { label: "Duplicate", icon: Copy02Icon, disabled: full, shortcut: "D", onSelect: () => duplicate(found.widget, found.page.id) },
      { label: targets.length > 1 ? `Remove ${targets.length} widgets` : "Remove", icon: Delete02Icon, destructive: true, separatorBefore: true,
        onSelect: () => { commit(removeWidgets(draft, targets)); selectPage(found.page.id) } },
    ]
  }

  /** Right-click actions for empty canvas; the canvas adds its zoom actions after these. */
  const canvasMenu: EditorMenuEntry[] = readOnly ? [] : [
    ...(catalog.size > 0 ? [{ label: "Add widget", icon: Add01Icon, disabled: full || !pages.length, onSelect: () => setPicker(true) }] : []),
    { label: "Add page from picker…", icon: Layers01Icon, disabled: configuration.pages.length >= 32 && !catalog.size, onSelect: () => setPagePicker(true) },
    { label: "Add grid page", icon: DashboardSquareAddIcon, disabled: configuration.pages.length >= 32, onSelect: addPageNow },
    { label: pasteLabel, icon: ClipboardPasteIcon, disabled: !copied.length || full || !pages.length, shortcut: "V", onSelect: () => paste() },
    { label: unplaced > 1 ? `Auto arrange ${unplaced} widgets` : "Auto arrange", icon: MagicWand01Icon, disabled: unplaced === 0,
      separatorBefore: true, onSelect: autoArrange },
  ]

  /** Moves every widget unplaced in this orientation onto a page, adding pages when the others have no room. One undo step. */
  function autoArrange() {
    const result = arrangeUnplaced(draft, orientation, sizeOf, current => ({ id: crypto.randomUUID(), name: nextPageName(current) }))
    if (result.placed) commit(result.draft)
    if (result.addedPages[0]) revealPage(result.addedPages[0])
    const added = result.addedPages.length ? ` · added ${result.addedPages.length} ${result.addedPages.length === 1 ? "page" : "pages"}` : ""
    const total = result.placed + result.left.length
    if (!result.left.length) {
      toastManager.add({ type: "success", title: `Placed ${result.placed} ${result.placed === 1 ? "widget" : "widgets"}${added}` })
      return
    }
    toastManager.add({ type: "warning", title: `Placed ${result.placed} of ${total} widgets${added}`, description: arrangeLeftReason(result.left) })
  }

  async function copyPage(event: FormEvent) {
    event.preventDefault()
    if (!copying?.targetId || !onCopyPage) return
    const target = copyTargets.find(item => item.id === copying.targetId)
    setCopying({ ...copying, busy: true, error: undefined })
    try {
      await onCopyPage(copying.page, copying.targetId)
      setCopying(null)
      toastManager.add({ type: "success", title: "Page copied", description: `${copying.page.name} was added to ${target?.name ?? "the display"}'s draft.` })
    } catch (error) {
      setCopying(current => current && { ...current, busy: false, error: error instanceof Error ? error.message : "The page couldn't be copied." })
    }
  }

  /** Adds a page named "Page N" straight away and puts its name field in focus, so typing renames it. */
  function addPageNow() {
    const id = crypto.randomUUID()
    change(addPage(configuration, id, newPageName(), selected && !selected.cover ? selected.id : undefined))
    revealPage(id)
    setEditName({ id, token: Date.now() })
  }

  function renamePage(id: string, name: string) {
    change({ ...configuration, pages: configuration.pages.map(page => page.id === id ? { ...page, name } : page) })
  }

  // Always on hand, whatever is selected, at the right end of the canvas bar, next to where the settings sheet opens.
  const settingsButton = displaySettings && <Button variant="outline" onClick={displaySettings.open}
    title="Changes reach the display right away, without publishing"><StudioIcon icon={Settings02Icon} />Display settings</Button>
  const orientationSwitch = <OrientationSwitch value={orientation} available={orientations.filter(item => configuration.profiles[item])} onChange={setOrientation} />
  const unplacedBadge = unplaced > 0 && <StatusBadge tone="warning">{unplaced} unplaced</StatusBadge>
  // Selects every widget that still needs a resource, so each can be set up from the inspector in turn.
  const unreadyButton = wide && unready.length > 0 && <Button variant="ghost" size="sm" className="h-auto p-0 hover:bg-transparent"
    onClick={() => {
      setWidgetIds(unready.map(widget => widget.id))
      setFocusWidget({ id: unready[0]!.id })
    }}><StatusBadge tone="warning">{unready.length} {unready.length === 1 ? "needs" : "need"} setup</StatusBadge></Button>
  const missing = !readOnly && wide && missingLayouts(configuration).length > 0

  const Heading = narrowShell ? "h1" : "h2"
  const narrowContent = screenNeeded ? <ScreenNeeded configuration={configuration} reportedScreen={reportedScreen}
    readOnly={readOnly || Boolean(viewConfiguration)} onChange={change} /> : <div className="mx-auto grid w-full max-w-xl content-start gap-4 px-4 pt-4 pb-10">
    <div>
      {pagesLink && <Breadcrumb aria-label="Breadcrumb" className="mb-2">
        <BreadcrumbList className="gap-2 text-xs text-haku-secondary sm:gap-2">
          <BreadcrumbItem><BreadcrumbLink render={<Link to={pagesLink} />} className="hover:underline">{name}</BreadcrumbLink></BreadcrumbItem>
          <BreadcrumbSeparator>/</BreadcrumbSeparator>
        </BreadcrumbList>
      </Breadcrumb>}
      <Heading className="text-2xl leading-8 font-normal">Pages</Heading>
      <div className="mt-1 flex min-h-8 flex-wrap items-center justify-between gap-2 text-sm text-haku-secondary">
        {narrowStatus ?? <p>{viewConfiguration ? "Published preview" : "Draft preview"}</p>}
        {unplacedBadge}
      </div>
    </div>
    <div className="empty:hidden flex flex-wrap items-center gap-2">
      {orientations.filter(item => configuration.profiles[item]).length > 1 && orientationSwitch}
      {settingsButton}
    </div>
    {!narrowShell && controls && <div className="flex flex-wrap items-center gap-2">{controls}</div>}
    <div className="empty:hidden grid gap-2">{notices}</div>
    <PhonePreview pages={pages} selectedId={selected?.id ?? configuration.homePageId ?? undefined} onSelect={selectPage}
      orientation={orientation} profile={profile} catalog={catalog} resources={resources} editorLink={editorLink} />
  </div>
  if (!wide && narrowShell) return narrowShell(narrowContent)

  return <ToastProvider position="bottom-left"><main onKeyDown={shortcut} className={`editor-workspace flex min-h-dvh flex-col bg-haku-canvas text-haku-primary${wide ? " studio-shell-type" : ""}`}>
    <ShellHeader>
      <ShellBrand><Link to="/overview" aria-label="Haku, go to Overview" className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><Brand label="Haku" /></Link></ShellBrand>
      {wide && pagesLink ? <Breadcrumb aria-label="Breadcrumb" className="min-w-0 px-4">
        <BreadcrumbList className="flex-nowrap text-[13px] sm:gap-2">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to={pagesLink} />} className="inline-flex items-center gap-1.5 text-haku-secondary"
              aria-label="Displays, back to Pages" title="Back to Pages">
              <StudioIcon icon={ArrowLeft02Icon} className="size-4" aria-hidden />Displays
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator className="text-haku-tertiary">/</BreadcrumbSeparator>
          <BreadcrumbItem className="min-w-0">
            <h1 className="min-w-0 truncate font-normal"><BreadcrumbPage className="text-haku-primary">{name}</BreadcrumbPage></h1>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb> : <h1 className="min-w-0 truncate px-4 text-[13px] font-normal">{name}</h1>}
      {saveState}
      <ShellHeaderActions>{header}</ShellHeaderActions>
    </ShellHeader>
    {wide ? <div className="flex h-[max(36rem,calc(100dvh-3.5rem))] min-h-0">
      <section aria-label="Editor workspace" className="editor-canvas-column relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div ref={chromeRef} data-editor-chrome className="pointer-events-none absolute inset-x-0 top-0 z-10 grid gap-y-0.5 pb-2 *:*:pointer-events-auto">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 ps-8 pe-5 pt-6">
            {!screenNeeded && orientationSwitch}
            <div role="group" aria-label="Editor actions" className="ms-auto flex flex-wrap items-center gap-2">
              {unreadyButton}{unplacedBadge}{controls}
              {/* Display settings save live, so a divider sets them apart from the draft controls; the sheet opens on this side. */}
              {settingsButton && <>{controls && <span aria-hidden className="mx-1 h-5 w-px bg-haku-divider" />}{settingsButton}</>}
            </div>
          </div>
          <div className="flex min-h-5 flex-wrap items-end gap-x-3 ps-8 pe-5 text-xs text-haku-secondary">{feedback}</div>
          <div className="empty:hidden grid max-w-3xl gap-2 ps-8 pe-5 pt-1.5">
            {notices}
            {missing && <Alert variant="warning">Some pages are missing an enabled orientation.
              <Button variant="outline" size="sm" onClick={() => commit(generateMissingLayouts(draft, lightFootprint))}>Generate missing layouts</Button>
            </Alert>}
          </div>
        </div>
        {screenNeeded ? <ScreenNeeded configuration={configuration} reportedScreen={reportedScreen} readOnly={readOnly || Boolean(viewConfiguration)}
          onChange={change} /> : chrome > 0 && <ReactFlowProvider>
          <EditorCanvas configuration={configuration} orientation={orientation} selected={selected?.id} focusPage={focusPage} focusWidget={focusWidget}
            onSelect={selectPage} actions={pageActions} pageMenu={(page, index, total) => withHistory(pageMenu(page, index, total))}
            widgetMenu={id => withHistory(widgetMenu(id))} canvasMenu={withHistory(canvasMenu)}
            onAddWidget={!readOnly && catalog.size && !full ? id => { selectPage(id); setPicker(true) } : undefined}
            selectedWidgets={widgetIds} onSelectWidgets={setWidgetIds} onMoveWidgets={move} parking={draft.parking} resources={resources} catalog={catalog} readOnly={readOnly}
            onRenamePage={viewConfiguration ? undefined : renamePage} editName={editName}
            chrome={chrome} displayStyle={displayStyle} displayBackground={displaySettings?.background ?? null}
            toolbar={<Toolbar aria-label="Canvas tools" className="editor-canvas-tools absolute z-10 bottom-[22px] left-1/2 h-12 -translate-x-1/2 items-center gap-1.5 border-haku-divider bg-haku-raised px-1.5 shadow-md">
              {!readOnly && <ToolbarGroup>
                {catalog.size > 0 && <ToolbarButton disabled={full || !pages.length} onClick={() => setPicker(true)}
                  render={<Button variant="jade" size="sm" />}><StudioIcon icon={Add01Icon} />Add widget</ToolbarButton>}
                {/* Doc 35: Add page opens the page picker; the icon button beside it adds an empty grid page at once. */}
                <div role="group" aria-label="Add page" className="flex">
                  <ToolbarButton disabled={configuration.pages.length >= 32 && !catalog.size} onClick={() => setPagePicker(true)}
                    render={<Button variant="outline" size="sm" className="rounded-e-none" />}><StudioIcon icon={Layers01Icon} />Add page</ToolbarButton>
                  <Tooltip>
                    <TooltipTrigger render={<ToolbarButton disabled={configuration.pages.length >= 32} onClick={addPageNow} aria-label="Add grid page"
                      render={<Button variant="outline" size="icon-sm" className="rounded-s-none border-s-0" />} />}>
                      <StudioIcon icon={DashboardSquareAddIcon} />
                    </TooltipTrigger>
                    <TooltipPopup>Add grid page</TooltipPopup>
                  </Tooltip>
                </div>
              </ToolbarGroup>}
              {!readOnly && <ToolbarSeparator orientation="vertical" />}
              <ToolbarGroup aria-label="History" className="gap-0 rounded-md bg-shell p-0.5">
                <ToolbarButton disabled={readOnly || !before.length} onClick={undo} aria-label="Undo"
                  render={<Button variant="ghost" size="icon-sm" />}><StudioIcon icon={Undo02Icon} /></ToolbarButton>
                <ToolbarButton disabled={readOnly || !after.length} onClick={redo} aria-label="Redo"
                  render={<Button variant="ghost" size="icon-sm" />}><StudioIcon icon={Redo02Icon} /></ToolbarButton>
              </ToolbarGroup>
              <EditorZoom chrome={chrome} />
            </Toolbar>} />
        </ReactFlowProvider>}
      </section>
      <aside aria-label={fullPageOf ? "Full Page inspector" : picked ? "Widget inspector" : selected ? "Page inspector" : "Display inspector"} className="w-[300px] shrink-0 overflow-y-auto border-s border-haku-divider-subtle bg-shell p-5">
        {fullPageOf ? <FullPageInspector key={fullPageOf.page.id} pageName={fullPageOf.page.name}
            home={configuration.homePageId === fullPageOf.page.id}
            subtitle={`${fullPageOf.page.cover ? "Cover" : `Page ${String(pages.indexOf(fullPageOf.page) + 1).padStart(2, "0")} · Full Page`} · ${catalog.get(fullPageOf.widget.definitionId)?.title ?? "Widget"}`}
            widget={fullPageWidgetHasFields(catalog.get(fullPageOf.widget.definitionId)) && <WidgetInspector headless selectedCount={1} widget={fullPageOf.widget} page={fullPageOf.page}
              profile={pageProfile(configuration, fullPageOf.page, orientation)} resources={resources} entry={catalog.get(fullPageOf.widget.definitionId)}
              onEdit={widget => change({ ...configuration, pages: configuration.pages.map(page => page.id === fullPageOf.page.id
                ? { ...page, widgets: page.widgets.map(item => item.id === widget.id ? widget : item) } : page) })}
              onMove={() => undefined} />}
            page={<PageInspector embedded page={fullPageOf.page} index={pages.indexOf(fullPageOf.page)} orientation={orientation}
              configuration={configuration} onChangeConfiguration={viewConfiguration ? undefined : next => change(next)}
              readOnly={readOnly} catalog={catalog} preview={displayStyle} onSelectWidget={() => undefined}
              onChangePage={viewConfiguration ? undefined : next => change({ ...configuration, pages: configuration.pages.map(page => page.id === next.id ? next : page) })} />} />
          : picked ? <WidgetInspector key={picked.widget.id}
            selectedCount={widgetIds.length}
            widget={picked.widget} page={picked.page}
            profile={pageProfile(configuration, picked.page, orientation)}
            placement={findPlacement(picked.page, orientation, picked.widget.id)} resources={resources} entry={catalog.get(picked.widget.definitionId)}
            parked={parkedFootprint(draft.parking, orientation, picked.widget.id, footprintsFor(catalog.get(picked.widget.definitionId)))}
            parkedAt={findPlacement(picked.page, orientation, picked.widget.id) ? undefined
              : unplacedSpots(configuration, draft.parking, picked.page, orientation, catalog).get(picked.widget.id)}
            onEdit={widget => change({ ...configuration, pages: configuration.pages.map(page => page.id === picked.page.id
              ? { ...page, widgets: page.widgets.map(item => item.id === widget.id ? widget : item) } : page) })}
            onMove={target => move([{ id: picked.widget.id, target }])} />
          : selected ? <PageInspector page={selected} index={pages.indexOf(selected)} profile={pageProfile(configuration, selected, orientation)} orientation={orientation}
            configuration={configuration} onChangeConfiguration={viewConfiguration ? undefined : next => change(next)}
            readOnly={readOnly} catalog={catalog} preview={displayStyle}
            onAddWidget={!readOnly && !viewConfiguration && catalog.size && !full ? () => setPicker(true) : undefined}
            onChangePage={viewConfiguration ? undefined : next => change({ ...configuration, pages: configuration.pages.map(page => page.id === next.id ? next : page) })}
            onSelectWidget={widget => {
              setWidgetIds([widget.id])
              setFocusWidget({ id: widget.id })
            }} />
          : <DisplayInspector name={name} configuration={configuration} orientation={orientation} pages={pages} onRevealPage={revealPage}
            readOnly={readOnly} reportedScreen={reportedScreen} displaySettings={displaySettings} preview={displayStyle}
            onChangeConfiguration={viewConfiguration ? undefined : next => commit({ ...draft, configuration: next })} />}
      </aside>
    </div> : narrowContent}
    <PagePicker open={pagePicker} onOpenChange={setPagePicker} catalog={catalog}
      covers={new Set(configuration.pages.flatMap(page => page.cover ? [page.cover] : []))} onAdd={addPageChoice} />
    <WidgetPicker open={picker} onOpenChange={setPicker} catalog={catalog} pageName={widgetTarget?.name ?? "a new page"}
      onAdd={choices => addChoices(choices)} />
    <Dialog open={Boolean(copying)} onOpenChange={open => { if (!open && !copying?.busy) setCopying(null) }}>
      {copying && <DialogPopup showCloseButton={false}>
        <form onSubmit={event => void copyPage(event)}>
          <DialogHeader>
            <DialogTitle>Copy page</DialogTitle>
            <DialogDescription>Add a copy of {copying.page.name} to another display's draft. Its widgets keep their resources and settings.</DialogDescription>
            <Field>
              <FieldLabel id="editor-copy-target">Display</FieldLabel>
              <Select items={copyTargets.map(item => ({ value: item.id, label: item.name }))} value={copying.targetId}
                onValueChange={value => setCopying({ ...copying, targetId: value, error: undefined })}>
                <SelectTrigger aria-labelledby="editor-copy-target" className="w-full"><SelectValue placeholder="Choose a display" /></SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>{copyTargets.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectPopup>
              </Select>
            </Field>
            {copying.error && <Alert variant="error">{copying.error}</Alert>}
          </DialogHeader>
          <DialogFooter><DialogClose render={<Button variant="ghost" disabled={copying.busy} />}>Cancel</DialogClose>
            <Button type="submit" variant="jade" disabled={!copying.targetId} loading={copying.busy}>Copy page</Button>
          </DialogFooter>
        </form>
      </DialogPopup>}
    </Dialog>
  </main></ToastProvider>
}

function showPlacementIssue(description: string) {
  toastManager.add({ id: "editor-placement", type: "error", title: "Can't place widget", description })
}

function OrientationSwitch({ value, available, onChange }: {
  value: Orientation; available: Orientation[]; onChange: (orientation: Orientation) => void
}) {
  if (available.length < 2) return <span className="px-2 py-1 text-sm text-haku-secondary">{orientationLabel[value]}</span>
  return <SegmentedControl role="group" aria-label="Orientation" className="editor-orientation">
    {available.map(item => <SegmentedControlItem key={item} className="text-haku-secondary" aria-pressed={value === item}
      data-pressed={value === item || undefined} onClick={() => onChange(item)}>{orientationLabel[item]}</SegmentedControlItem>)}
  </SegmentedControl>
}

/** Tracks an element's rendered height, so the canvas can keep pages clear of the controls floating over it. */
function useElementHeight<T extends HTMLElement>() {
  const [height, setHeight] = useState(0)
  const ref = useCallback((element: T | null) => {
    if (!element) return
    const update = () => setHeight(Math.ceil(element.getBoundingClientRect().height))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, height] as const
}
