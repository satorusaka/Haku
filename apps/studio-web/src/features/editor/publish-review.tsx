import { v1BoundResourceIds, v1FollowsHousehold, v1PublicationIssues, withoutWorkBoard, workBoardWidgets, type FieldIssue, type Orientation, type V1Configuration } from "@haku/contracts"
import { Upload04Icon } from "@hugeicons/core-free-icons"
import { displayEventKinds } from "@haku/contracts/widgets"
import { orderedPages } from "@/features/displays/page-order"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Alert } from "@/components/ui/alert"
import { controlInputs, footprintsFor, presentedInput, type WidgetCatalog } from "./catalog"
import { orientationLabel, type EditorDraft } from "./model"
import { findPlacement } from "./placement"
import { widgetName, type BindableLight } from "./widget-inspector"

export type ReviewTarget = { pageId: string; widgetId?: string; orientation?: Orientation }
type ReviewIssue = FieldIssue & { target?: ReviewTarget }

function canonical(value: unknown) {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item
    const record = item as Record<string, unknown>
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
  })
}

/** Moving a widget puts it last in its page's lists. Their order shows nowhere, so it isn't a difference. */
function unordered(configuration: V1Configuration) {
  const byId = <T,>(items: T[], id: (item: T) => string) => [...items].sort((a, b) => id(a) < id(b) ? -1 : 1)
  return { ...configuration, pages: configuration.pages.map(page => ({
    ...page, widgets: byId(page.widgets, item => item.id),
    layouts: Object.fromEntries(Object.entries(page.layouts).map(([orientation, layout]) =>
      [orientation, layout && { ...layout, placements: byId(layout.placements, item => item.instanceId) }])),
  })) }
}

export function sameConfiguration(a: V1Configuration, b: V1Configuration) {
  return a === b || canonical(unordered(a)) === canonical(unordered(b))
}

/** Whether two drafts hold the same thing, so edits that were put back don't count as unsaved. */
export function sameDraft(a: EditorDraft, b: EditorDraft) {
  if (a === b) return true
  const parked = (draft: EditorDraft) => draft.parking.map(canonical).sort()
  return canonical(parked(a)) === canonical(parked(b)) && sameConfiguration(a.configuration, b.configuration)
}

const orientations = ["landscape", "portrait"] as const

/** What publishing `draft` would change. Its work board isn't published, so it is never a change (HAK-730). */
export function publicationChanges(draft: V1Configuration, live?: V1Configuration, catalog?: WidgetCatalog) {
  const result: string[] = []
  if (!live) return ["First publication"]
  const next = withoutWorkBoard(draft)
  const previousPages = new Map(live.pages.map(page => [page.id, page]))
  const newPageIds = new Set(next.pages.map(page => page.id))
  const previousWidgets = new Map(live.pages.flatMap(page => page.widgets.map(widget => [widget.id, { page, widget }] as const)))
  const nextWidgetIds = new Set(next.pages.flatMap(page => page.widgets.map(widget => widget.id)))
  for (const page of live.pages) if (!newPageIds.has(page.id)) result.push(`Removed ${page.name}`)
  for (const page of next.pages) {
    const previous = previousPages.get(page.id)
    if (!previous) result.push(`Added ${page.name}`)
    else {
      if (previous.name !== page.name) result.push(`Renamed ${previous.name} to ${page.name}`)
      if (canonical(previous.background) !== canonical(page.background)) result.push(`Background changed on ${page.name}`)
      if (canonical(previous.appearance) !== canonical(page.appearance)) result.push(`Appearance changed on ${page.name}`)
      if (previous.zoom !== page.zoom) result.push(`Zoom changed on ${page.name}`)
      for (const orientation of orientations) {
        if (Boolean(previous.layouts[orientation]) !== Boolean(page.layouts[orientation])) {
          result.push(`${orientationLabel[orientation]} layout ${page.layouts[orientation] ? "added to" : "removed from"} ${page.name}`)
        }
      }
    }
    for (const widget of page.widgets) {
      const name = widgetName(widget, catalog)
      const prior = previousWidgets.get(widget.id)
      if (!prior) {
        result.push(`${name} added to ${page.name}`)
        continue
      }
      if (prior.page.id !== page.id) result.push(`${name} moved to ${page.name}`)
      else {
        for (const orientation of orientations) {
          const before = findPlacement(prior.page, orientation, widget.id)
          const after = findPlacement(page, orientation, widget.id)
          if (canonical(before) === canonical(after)) continue
          const action = !before ? "placed" : !after ? "unplaced"
            : before.col !== after.col || before.row !== after.row ? "moved" : "resized"
          result.push(`${name} ${action} on ${page.name} in ${orientationLabel[orientation]}`)
        }
      }
      const previousName = widgetName(prior.widget, catalog)
      if (name !== previousName) result.push(`${previousName} renamed to ${name}`)
      const { label: _currentLabel, ...settings } = widget.settings
      const { label: _previousLabel, ...previousSettings } = prior.widget.settings
      if (widget.definitionId !== prior.widget.definitionId || canonical(settings) !== canonical(previousSettings)) {
        result.push(`Settings changed for ${name}`)
      }
      if (canonical(widget.bindings) !== canonical(prior.widget.bindings)) result.push(`Binding changed for ${name}`)
      if (canonical(widget.complications) !== canonical(prior.widget.complications)) result.push(`Complications changed for ${name}`)
    }
  }
  for (const [id, { page, widget }] of previousWidgets) {
    if (!nextWidgetIds.has(id) && newPageIds.has(page.id)) result.push(`${widgetName(widget, catalog)} removed from ${page.name}`)
  }
  if (canonical(next.pageOrder.filter(id => previousPages.has(id))) !== canonical(live.pageOrder.filter(id => newPageIds.has(id)))) {
    result.push("Page order changed")
  }
  if (live.homePageId !== next.homePageId) {
    const home = next.pages.find(page => page.id === next.homePageId)
    result.push(home ? `Home changed to ${home.name}` : "Home cleared")
  }
  if (canonical(next.profiles) !== canonical(live.profiles) || next.defaultOrientation !== live.defaultOrientation) result.push("Display profile changed")
  // Anything published that the list above doesn't name still counts, so Publish never hides a real change.
  if (!result.length && !sameConfiguration(next, live)) result.push("Other changes")
  return result
}

const measured = /^(landscape|portrait) (\d+x\d+|page) at (\d+)% (\w+): needs (\d+)×(\d+) px, has (\d+)×(\d+)\./

/**
 * The server's measurement refusals (one per orientation, size, zoom and variant) folded into one line per widget,
 * orientation and size, naming the zooms that don't fit and the largest shortfall. Other issues pass through.
 */
export function measurementIssues(config: V1Configuration, issues: readonly FieldIssue[], catalog?: WidgetCatalog): ReviewIssue[] {
  const groups = new Map<string, { issue: FieldIssue; orientation: Orientation; footprint: string; zooms: Set<number>; needs: [number, number]; has: [number, number] }>()
  const result: ReviewIssue[] = []
  for (const issue of issues) {
    const match = measured.exec(issue.message)
    const target = targetForIssue(config, issue.path)
    if (!match) {
      result.push({ ...issue, target })
      continue
    }
    const [, orientation, footprint, zoom, , needsW, needsH, hasW, hasH] = match
    const key = `${issue.path} ${orientation} ${footprint}`
    let group = groups.get(key)
    if (!group) {
      group = { issue, orientation: orientation as Orientation, footprint: footprint!, zooms: new Set(), needs: [0, 0], has: [Number(hasW), Number(hasH)] }
      groups.set(key, group)
      result.push({ ...issue, target, message: key })
    }
    group.zooms.add(Number(zoom))
    // The worst shortfall: the zoom where the tile is short by the most.
    const short = (needs: readonly number[], has: readonly number[]) => Math.max(needs[0]! - has[0]!, needs[1]! - has[1]!)
    const needs = [Number(needsW), Number(needsH)] as const
    const has = [Number(hasW), Number(hasH)] as const
    if (short(needs, has) > short(group.needs, group.has)) Object.assign(group, { needs: [...needs], has: [...has] })
  }
  return result.map(item => {
    const group = groups.get(item.message)
    if (!group) return item
    const target = item.target
    const page = config.pages.find(entry => entry.id === target?.pageId)
    const widget = page?.widgets.find(entry => entry.id === target?.widgetId)
    const zooms = [...group.zooms].sort((a, b) => a - b).map(zoom => `${zoom}%`)
    const size = group.footprint === "page" ? "Full Page" : group.footprint.replace("x", "×")
    const where = page ? ` on ${page.name}` : ""
    return {
      ...item, target: target && { ...target, orientation: group.orientation },
      message: `${widget ? widgetName(widget, catalog) : "A widget"}${where} doesn’t fit ${group.footprint === "page" ? "as a" : "at"} ${size} in ${group.orientation} (${zooms.join(", ")} zoom): `
        + `it needs ${group.needs[0]}×${group.needs[1]} px and has ${group.has[0]}×${group.has[1]}. ${group.footprint === "page" ? "Show less in its page layout." : "Choose a larger size."}`,
    }
  })
}

function targetForIssue(config: V1Configuration, path: string): ReviewTarget | undefined {
  const match = /^\/configuration\/pages\/(\d+)(?:\/(widgets|layouts)\/([^/]+))?/.exec(path)
  const page = match && config.pages[Number(match[1])]
  if (!page) return
  const part = match[3]
  if (match[2] === "widgets") return { pageId: page.id, widgetId: page.widgets[Number(part)]?.id }
  return { pageId: page.id, ...(part === "landscape" || part === "portrait" ? { orientation: part } : {}) }
}

/** Widgets with a place in only one of the display's two layouts, counted by the layout they show in. */
export function oneLayoutOnly(config: V1Configuration): Partial<Record<Orientation, number>> {
  const result: Partial<Record<Orientation, number>> = {}
  if (!config.profiles.landscape || !config.profiles.portrait) return result
  for (const page of config.pages) {
    if (page.fullPage) continue
    for (const widget of page.widgets) {
      const shown = orientations.filter(orientation => findPlacement(page, orientation, widget.id))
      if (shown.length === 1) result[shown[0]!] = (result[shown[0]!] ?? 0) + 1
    }
  }
  return result
}

/**
 * Publication problems Studio can see before the server checks. `published` is the display's active configuration:
 * a binding it already holds may stay even after the Owner disables that resource (ADR-025).
 */
export function reviewIssues(draft: V1Configuration, resources: readonly BindableLight[], catalog: WidgetCatalog, published?: V1Configuration): ReviewIssue[] {
  const config = withoutWorkBoard(draft)
  const available = new Map(resources.filter(item => item.availability !== "retired").map(item => [item.id, item]))
  const kept = new Set(published?.pages.flatMap(page => page.widgets.flatMap(widget => Object.values(widget.bindings).flatMap(v1BoundResourceIds))) ?? [])
  const result: ReviewIssue[] = v1PublicationIssues(config, true).map(issue => ({ ...issue, target: targetForIssue(config, issue.path) }))
  for (const [pageIndex, page] of config.pages.entries()) {
    for (const [index, widget] of page.widgets.entries()) {
      const entry = catalog.get(widget.definitionId)
      const inputs = entry?.manifest.inputs ?? {}
      const presented = presentedInput(page, widget, entry)
      for (const [key, { capability, optional }] of Object.entries(inputs)) {
        if (key === presented) continue
        // The server binds the household's defaults at publish and says if it has none (P-HAK-17).
        if (v1FollowsHousehold(widget.bindings[key])) continue
        // Every resource of the input must be usable; a multi-resource input needs at least one. An optional input may stay empty.
        const ids = v1BoundResourceIds(widget.bindings[key])
        const usable = (id: string) => available.get(id)?.capabilities.includes(capability) || (!available.has(id) && kept.has(id))
        if (ids.length ? ids.every(usable) : optional) continue
        result.push({
          code: "RESOURCE_UNAVAILABLE", path: `/configuration/pages/${pageIndex}/widgets/${index}/bindings/${key}`,
          message: `Choose ${capability.startsWith("light.") ? "a light" : "a resource"} for ${widgetName(widget, catalog)} on ${page.name}.`,
          target: { pageId: page.id, widgetId: widget.id },
        })
      }
    }
    for (const orientation of orientations) {
      for (const placement of page.layouts[orientation]?.placements ?? []) {
        const widget = page.widgets.find(item => item.id === placement.instanceId)
        const footprints = footprintsFor(widget && catalog.get(widget.definitionId))
        if (!footprints.some(size => size.cols === placement.cols && size.rows === placement.rows)) {
          result.push({ code: "UNSUPPORTED_FOOTPRINT", path: `/configuration/pages/${pageIndex}/layouts/${orientation}`,
            message: `Choose a supported size on ${page.name} in ${orientation}.`,
            target: { pageId: page.id, widgetId: placement.instanceId, orientation } })
        }
      }
    }
  }
  return result
}

export function PublishReview({ name, configuration: draft, live, resources, catalog, issues, serverIssues, error, busy, blocked, onClose, onPublish, onGoTo }: {
  name: string; configuration: V1Configuration; live?: V1Configuration; catalog?: WidgetCatalog;
  resources: readonly BindableLight[]; issues: ReviewIssue[]; serverIssues: FieldIssue[];
  error: string; busy: boolean; blocked: boolean; onClose: () => void; onPublish: () => void; onGoTo: (target: ReviewTarget) => void;
}) {
  const configuration = withoutWorkBoard(draft)
  const board = draft.pages.reduce((total, page) => total + workBoardWidgets(draft, page).length, 0)
  const single = oneLayoutOnly(configuration)
  const pages = orderedPages(configuration)
  const rotating = pages.filter(page => !page.cover)
  const covers = pages.filter(page => page.cover && page.widgets[0])
  const home = pages.find(page => page.id === configuration.homePageId)
  const changed = publicationChanges(configuration, live, catalog)
  const known = new Map(resources.filter(item => item.availability !== "retired").map(item => [item.id, item]))
  const controls = { allowed: 0, readOnly: 0, unbound: 0 }
  for (const page of pages) {
    for (const widget of page.widgets) {
      // Only inputs the widget sends commands to count here; read-only widgets such as sensors have nothing to allow.
      const manifest = catalog?.get(widget.definitionId)?.manifest
      const presented = presentedInput(page, widget, catalog?.get(widget.definitionId))
      for (const input of manifest ? controlInputs(manifest) : []) {
        if (input === presented || v1FollowsHousehold(widget.bindings[input])) continue
        const ids = v1BoundResourceIds(widget.bindings[input])
        if (!ids.length) {
          if (!manifest!.inputs[input]!.optional) controls.unbound++
          continue
        }
        for (const id of ids) {
          const resource = known.get(id)
          if (!resource) controls.unbound++
          else if (resource.allowDeviceControl) controls.allowed++
          else controls.readOnly++
        }
      }
    }
  }
  // Widgets this publication brings in from extensions (K23): publishing isn't blocked, but the source is named.
  const liveIds = new Set(live?.pages.flatMap(page => page.widgets.map(widget => widget.id)) ?? [])
  const fromExtensions = [...new Map(pages.flatMap(page => page.widgets)
    .filter(widget => !liveIds.has(widget.id))
    .flatMap(widget => { const entry = catalog?.get(widget.definitionId); return entry?.extension ? [[entry.id, entry] as const] : [] })).values()]
  const allIssues = [...issues, ...measurementIssues(configuration, serverIssues, catalog)]
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogPopup showCloseButton={!busy} className="max-w-[35rem]">
      <DialogHeader>
        <DialogTitle>Review and publish {name}</DialogTitle>
      </DialogHeader>
      <DialogPanel className="px-0">
        <dl className="divide-y border-y border-haku-divider-subtle text-sm">
          <ReviewRow label="Pages">{rotating.length} · {rotating.map(page => page.name).join(", ")}</ReviewRow>
          {covers.length > 0 && <ReviewRow label="Covers">{covers.map(page => `${displayEventKinds[page.cover!].title}: ${widgetName(page.widgets[0]!, catalog)}`).join(", ")}</ReviewRow>}
          <ReviewRow label="Home">{home?.name ?? "Choose a Home page"}
            {home && live?.homePageId === home.id && <span className="ms-2 text-haku-secondary">Unchanged</span>}
          </ReviewRow>
          <ReviewRow label="Changes">{changed.length ? <ul className="grid gap-1">{changed.map((line, index) => <li key={index}>{line}</li>)}</ul> : "No changes since the current publication"}</ReviewRow>
          <ReviewRow label="Controls">{controls.allowed} allowed · {controls.readOnly} read-only · {controls.unbound} unbound</ReviewRow>
          {orientations.some(orientation => single[orientation]) && <ReviewRow label="One layout">
            {orientations.flatMap(orientation => single[orientation] ? [<p key={orientation}>{single[orientation]} {single[orientation] === 1 ? "widget shows" : "widgets show"} only in {orientation}</p>] : [])}
          </ReviewRow>}
          {board > 0 && <ReviewRow label="Work board">{board} {board === 1 ? "widget" : "widgets"}, not published</ReviewRow>}
        </dl>
        {fromExtensions.length > 0 && <div className="px-4 pt-3">
          <Alert variant="info">
            <p className="font-medium">{fromExtensions.map(entry => `${entry.title} comes from ${entry.extension!.title} ${entry.extension!.version}`).join(". ")}.</p>
            <p className="text-haku-secondary">{name} loads it with this publication. Extension widgets are read-only.</p>
          </Alert>
        </div>}
        {(allIssues.length > 0 || error) && <div className="grid gap-2 px-4 py-3">
          {error && <Alert variant="error">{error}</Alert>}
          {allIssues.length > 0 && <Alert variant="warning">
            <p className="font-medium">Resolve these issues before publishing.</p>
            <ul className="grid gap-1">
              {allIssues.map((issue, index) => <li key={index}>
                {issue.target ? <Button variant="link" className="h-auto min-h-0 p-0 text-start whitespace-normal text-inherit underline sm:h-auto" disabled={busy}
                  onClick={() => onGoTo(issue.target!)}>{issue.message}</Button> : issue.message}
              </li>)}
            </ul>
          </Alert>}
        </div>}
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" disabled={busy} />}>Cancel</DialogClose>
        <Button variant="jade" disabled={busy || blocked || allIssues.length > 0 || changed.length === 0} onClick={onPublish}>
          <StudioIcon icon={Upload04Icon} />{busy ? "Publishing…" : "Publish"}
        </Button>
      </DialogFooter>
    </DialogPopup>
  </Dialog>
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
    <dt className="text-haku-secondary">{label}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
}
