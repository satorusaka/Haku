import { v1PublicationIssues, type FieldIssue, type Orientation, type V1Configuration } from "@haku/contracts"
import { Upload04Icon } from "@hugeicons/core-free-icons"
import { orderedPages } from "@/features/displays/page-order"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Alert } from "@/components/ui/alert"
import type { Footprint } from "./placement"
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

export function sameConfiguration(a: V1Configuration, b: V1Configuration) {
  return canonical(a) === canonical(b)
}

function changes(next: V1Configuration, live?: V1Configuration) {
  const result: string[] = []
  if (!live) return ["First publication"]
  const previousPages = new Map(live.pages.map(page => [page.id, page]))
  const newPageIds = new Set(next.pages.map(page => page.id))
  for (const page of live.pages) if (!newPageIds.has(page.id)) result.push(`Removed ${page.name}`)
  for (const page of next.pages) {
    const previous = previousPages.get(page.id)
    if (!previous) result.push(`Added ${page.name}`)
    else {
      if (previous.name !== page.name) result.push(`Renamed ${previous.name} to ${page.name}`)
      if (canonical(previous.widgets) !== canonical(page.widgets)) result.push(`Widgets or bindings changed on ${page.name}`)
      if (canonical(previous.layouts) !== canonical(page.layouts)) result.push(`Layout changed on ${page.name}`)
      if (canonical(previous.background) !== canonical(page.background)) result.push(`Background changed on ${page.name}`)
    }
  }
  if (canonical(next.pageOrder) !== canonical(live.pageOrder)) result.push("Page order changed")
  if (live.homePageId !== next.homePageId) result.push("Home changed")
  if (canonical(next.profiles) !== canonical(live.profiles) || next.defaultOrientation !== live.defaultOrientation) result.push("Display profile changed")
  return result
}

function targetForIssue(config: V1Configuration, path: string): ReviewTarget | undefined {
  const match = /^\/configuration\/pages\/(\d+)(?:\/(widgets|layouts)\/([^/]+))?/.exec(path)
  const page = match && config.pages[Number(match[1])]
  if (!page) return
  const part = match[3]
  if (match[2] === "widgets") return { pageId: page.id, widgetId: page.widgets[Number(part)]?.id }
  return { pageId: page.id, ...(part === "landscape" || part === "portrait" ? { orientation: part } : {}) }
}

export function reviewIssues(config: V1Configuration, resources: readonly BindableLight[], footprints: Footprint[]): ReviewIssue[] {
  const result: ReviewIssue[] = v1PublicationIssues(config, true).flatMap(issue => {
    const target = targetForIssue(config, issue.path)
    const page = config.pages.find(item => item.id === target?.pageId)
    if (issue.code !== "MISSING_PLACEMENT" || !target?.orientation || !page) return [{ ...issue, target }]
    const orientation = target.orientation
    const placed = new Set(page.layouts[orientation]?.placements.map(placement => placement.instanceId))
    return page.widgets.filter(widget => !placed.has(widget.id)).map(widget => ({
      ...issue, message: `Place ${widgetName(widget)} on ${page.name} in ${orientation}.`, target: { ...target, widgetId: widget.id },
    }))
  })
  for (const [pageIndex, page] of config.pages.entries()) {
    for (const [index, widget] of page.widgets.entries()) {
      if (!resources.some(item => item.id === widget.bindings.light && item.availability !== "retired" && item.capabilities.includes("light.power.v1"))) {
        result.push({
          code: "RESOURCE_NOT_SHARED", path: `/configuration/pages/${pageIndex}/widgets/${index}/bindings/light`,
          message: `Choose a shared light for ${widgetName(widget)} on ${page.name}.`, target: { pageId: page.id, widgetId: widget.id },
        })
      }
    }
    for (const orientation of ["landscape", "portrait"] as const) {
      for (const placement of page.layouts[orientation]?.placements ?? []) {
        if (!footprints.some(size => size.cols === placement.cols && size.rows === placement.rows)) {
          result.push({ code: "UNSUPPORTED_FOOTPRINT", path: `/configuration/pages/${pageIndex}/layouts/${orientation}`,
            message: `Choose a supported footprint on ${page.name} in ${orientation}.`,
            target: { pageId: page.id, widgetId: placement.instanceId, orientation } })
        }
      }
    }
  }
  return result
}

export function PublishReview({ name, configuration, live, resources, issues, serverIssues, error, busy, blocked, onClose, onPublish, onGoTo }: {
  name: string; configuration: V1Configuration; live?: V1Configuration;
  resources: readonly BindableLight[]; issues: ReviewIssue[]; serverIssues: FieldIssue[];
  error: string; busy: boolean; blocked: boolean; onClose: () => void; onPublish: () => void; onGoTo: (target: ReviewTarget) => void;
}) {
  const pages = orderedPages(configuration)
  const home = pages.find(page => page.id === configuration.homePageId)
  const changed = changes(configuration, live)
  const widgets = pages.flatMap(page => page.widgets)
  const controlReady = widgets.filter(widget => resources.some(resource => resource.id === widget.bindings.light && resource.allowDeviceControl)).length
  const readOnly = widgets.length - controlReady
  const allIssues = [...issues, ...serverIssues.map(issue => ({ ...issue, target: targetForIssue(configuration, issue.path) }))]
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogPopup showCloseButton={!busy} className="max-w-[35rem]">
      <DialogHeader>
        <DialogTitle>Review and publish {name}</DialogTitle>
        <DialogDescription>Pages, order, and Home publish together. The display keeps its current revision until the new one is ready.</DialogDescription>
      </DialogHeader>
      <DialogPanel className="px-0">
        <dl className="divide-y border-y border-haku-divider-subtle text-sm">
          <ReviewRow label="Pages">{pages.length} · {pages.map(page => page.name).join(", ")}</ReviewRow>
          <ReviewRow label="Home">{home?.name ?? "Choose a Home page"}</ReviewRow>
          <ReviewRow label="Changes">{changed.length ? <ul className="grid gap-1">{changed.map((line, index) => <li key={index}>{line}</li>)}</ul> : "No changes since the current publication"}</ReviewRow>
          <ReviewRow label="Controls">{controlReady} allowed · {readOnly} read-only or unbound</ReviewRow>
        </dl>
        {(allIssues.length > 0 || error) && <div className="grid gap-2 px-4 py-3">
          {error && <Alert variant="error">{error}</Alert>}
          {allIssues.length > 0 && <Alert variant="warning">
            <p className="font-medium">Resolve these issues before publishing.</p>
            <ul className="grid gap-1">
              {allIssues.map((issue, index) => <li key={index}>
                {issue.target ? <button className="text-left underline underline-offset-2" type="button" disabled={busy}
                  onClick={() => onGoTo(issue.target!)}>{issue.message}</button> : issue.message}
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
