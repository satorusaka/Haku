import { AlertCircleIcon, Alert02Icon, ArrowDown01Icon, ArrowTurnBackwardIcon, Delete02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { RequestError } from "@haku/browser"
import { Fragment, useId, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { useFleet } from "@/api/queries"
import { problemMessage } from "@/api/errors"
import { ActionMenu } from "@/components/haku/action-menu"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { MenuItem } from "@/components/ui/menu"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import {
  counted, releaseChanges, releasePackages, useExtensionImpact, useExtensionRemoval, useInstalledPackages, useAvailableUpdate, useRemove, useRollback, useUpdate, useUpdateImpact,
  type ExtensionRemoval, type InstalledExtension, type UpdateImpact,
} from "./data"
import { ExtensionIcon } from "./extension-icon"
import { UpdateNotes } from "./release-notes"
import { RuntimePermissions } from "./runtime-permissions"

type Action = "update" | "rollback" | "remove"

/** Display names for ids, from the fleet the Owner can see. */
export function useDisplayNames(ids: string[] | undefined) {
  const fleet = useFleet()
  return (ids ?? []).map(id => fleet.displays.find(display => display.id === id)?.name ?? "A display")
}

/** "Update now" for an update that waits: the same checked update dialog as the actions menu. */
export function UpdateNowButton({ extension, onDone, short, label }: {
  extension: InstalledExtension; onDone: (message: string) => void
  /** Just "Update", for a row that already names the version. */
  short?: boolean
  label?: string
}) {
  const update = useAvailableUpdate(extension.id)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={trigger} variant={short ? "outline" : "jade"} size={label ? "sm" : undefined} aria-label={label ?? (short ? `Update ${extension.manifest.title}` : undefined)} loading={update.isPending} disabled={!update.data}
      onClick={() => { setShown(true); setOpen(true) }}>{label ? "Install" : update.data && !short ? `Update to ${update.data.version}` : "Update"}</Button>
    {shown && <LifecycleDialog action="update" extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setShown(false)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

/** "Roll back" beside the version kept for it, or "Go back" from a test build. */
export function RollbackButton({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={trigger} variant="outline" size="sm" onClick={() => { setShown(true); setOpen(true) }}>{extension.testBuild ? "Go back" : "Roll back"}</Button>
    {shown && <LifecycleDialog action="rollback" extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setShown(false)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

/** "Remove", for an extension that is blocked. */
export function RemoveButton({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={trigger} variant="destructive-outline" onClick={() => { setShown(true); setOpen(true) }}>Remove</Button>
    {shown && <LifecycleDialog action="remove" extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setShown(false)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

/** Update, roll back or remove an installed extension (K30–K34). Each switches in one step and reports back through onDone. */
export function ExtensionActions({ extension, onDone, variant = "ghost" }: {
  extension: InstalledExtension; onDone: (message: string) => void; variant?: "ghost" | "outline"
}) {
  const update = useAvailableUpdate(extension.id).data
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function show(next: Action) { setAction(next); setOpen(true) }
  return <>
    <ActionMenu label={`${extension.manifest.title} actions`} variant={variant} triggerRef={trigger}>
      {update && update.version !== (extension.testBuild && extension.previousVersion) && <MenuItem onClick={() => show("update")}><StudioIcon icon={ReloadIcon} aria-hidden />{extension.testBuild ? "Install published" : "Update to"} {update.version}</MenuItem>}
      {extension.previousVersion && <MenuItem onClick={() => show("rollback")}>
        <StudioIcon icon={ArrowTurnBackwardIcon} aria-hidden />{extension.testBuild ? "Go back" : "Roll back"} to {extension.previousVersion}
      </MenuItem>}
      <MenuItem variant="destructive" onClick={() => show("remove")}><StudioIcon icon={Delete02Icon} aria-hidden />Remove</MenuItem>
    </ActionMenu>
    {action && <LifecycleDialog key={action} action={action} extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setAction(null)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-h-12 items-center gap-3 py-2 text-sm">
    <dt className="w-28 shrink-0 text-haku-secondary">{label}</dt><dd className="min-w-0 wrap-anywhere">{children}</dd>
  </div>
}

/** What a new version may do that the installed one couldn't (HAK-213). */
export function NewAccess({ version, items }: { version: string; items: { text: string }[] }) {
  const heading = useId()
  if (!items.length) return null
  return <section aria-labelledby={heading} className="mb-6 rounded-xl border border-warning/32 bg-warning/4 p-4">
    <h3 id={heading} className="flex items-center gap-2 text-sm font-medium"><StudioIcon icon={Alert02Icon} aria-hidden className="size-4 text-warning" />New access in {version}</h3>
    <ul className="mt-2 grid gap-1.5 ps-6 text-sm">{items.map(item => <li key={item.text}>{item.text}</li>)}</ul>
  </section>
}

/** Everything a version may reach, folded away. */
export function AccessRow({ manifest, widened }: { manifest: InstalledExtension["manifest"]; widened: boolean }) {
  if (!manifest.runtime) return null
  return <Collapsible>
    <CollapsibleTrigger className="group flex min-h-12 w-full items-center gap-3 rounded-md py-2 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="w-28 shrink-0 text-haku-secondary">Access</span>
      <span className="min-w-0 flex-1">{widened ? "See everything it can reach" : "Nothing new"}</span>
      <StudioIcon icon={ArrowDown01Icon} aria-hidden className="size-4 shrink-0 text-haku-secondary transition-transform group-data-panel-open:rotate-180 motion-reduce:transition-none" />
    </CollapsibleTrigger>
    <CollapsiblePanel><RuntimePermissions manifest={manifest} /></CollapsiblePanel>
  </Collapsible>
}

/** "2 widgets and 1 complication", or nothing when there are none. */
const amount = (widgets: number, complications: number) =>
  [counted(widgets, "widget"), counted(complications, "complication")].filter(Boolean).join(" and ")

/** What uses an extension that is about to go: each display with how much it loses, and the connections. */
function RemovalFacts({ removal, failed }: { removal: ExtensionRemoval | undefined; failed: boolean }) {
  const unknown = failed ? "Couldn’t check" : "Checking…"
  return <>
    <Fact label="Used by">{!removal ? unknown : removal.displays.length ? <ul className="grid gap-1">
      {removal.displays.map(display => <li key={display.id}>{display.name} <span className="text-haku-secondary">
        · {[amount(display.widgetCount, display.complicationCount), display.photoBackground && "background"].filter(Boolean).join(", ")}</span></li>)}
    </ul> : "No displays"}</Fact>
    <Fact label="Connections">{!removal ? unknown : removal.connections.map(connection => connection.name).join(", ") || "None"}</Fact>
  </>
}

/** Says what goes with the extension before the Owner confirms (HAK-643). */
function RemovalWarning({ removal: { displays, connections } }: { removal: ExtensionRemoval }) {
  const losing = displays.filter(display => display.widgetCount || display.complicationCount)
  const total = (key: "widgetCount" | "complicationCount") => losing.reduce((sum, display) => sum + display[key], 0)
  const lost = amount(total("widgetCount"), total("complicationCount"))
  const lines = [
    lost && `${lost} will be removed from ${losing.length === 1 ? losing[0]!.name : `${losing.length} displays`}.`,
    displays.some(display => display.photoBackground) && "Backgrounds with its photos will be cleared.",
    connections.length && `${connections.length === 1 ? "Its connection" : `Its ${connections.length} connections`} and saved settings will be deleted.`,
  ].filter(line => typeof line === "string")
  return <Alert variant="warning" className="mt-4">
    <StudioIcon icon={Alert02Icon} aria-hidden />
    <AlertTitle>{lines[0]}</AlertTitle>
    {lines.length > 1 && <AlertDescription>{lines.slice(1).join(" ")}</AlertDescription>}
  </Alert>
}

/** Says what an update takes off displays before the Owner confirms (HAK-659). */
function UpdateWarning({ displays, active }: { displays: UpdateImpact["displays"]; active: string }) {
  const losing = displays.map(display => ({ ...display, titles: [...display.widgets, ...display.complications] })).filter(display => display.titles.length)
  const total = (key: "widgets" | "complications") => losing.reduce((sum, display) => sum + display[key].length, 0)
  const count = total("widgets") + total("complications")
  const photos = displays.filter(display => display.photos)
  const stopping = photos.length > 0 && `Photos on ${photos.length === 1 ? photos[0]!.name : `${photos.length} displays`} will stop updating.`
  if (!count) return stopping && <Alert variant="warning" className="mt-4">
    <StudioIcon icon={Alert02Icon} aria-hidden /><AlertTitle>{stopping}</AlertTitle>
  </Alert>
  return <Alert variant="warning" className="mt-4">
    <StudioIcon icon={Alert02Icon} aria-hidden />
    <AlertTitle>{count === 1 ? losing[0]!.titles[0] : amount(total("widgets"), total("complications"))} will be removed from {losing.length === 1 ? losing[0]!.name : `${losing.length} displays`}.</AlertTitle>
    <AlertDescription>
      {count > 1 && <ul className="grid gap-1">{losing.map(display => <li key={display.id}>
        {losing.length > 1 && <span className="text-foreground">{display.name}: </span>}{tally(display.titles)}
      </li>)}</ul>}
      <p>Rolling back to {active} won’t bring {count === 1 ? "it" : "them"} back.</p>
      {stopping && <p>{stopping}</p>}
    </AlertDescription>
  </Alert>
}

/** Why an update can't run, with the displays that hold it back, each a way to its editor (HAK-709). */
function UpdateRefused({ error, version, title }: { error: Error; version: string | undefined; title?: string }) {
  const problem = error instanceof RequestError ? error.problem : undefined
  const ids = problem?.affectedDisplayIds ?? []
  const names = useDisplayNames(ids)
  const links = ids.map((id, index) => <Fragment key={id}>{index > 0 && ", "}<Link to={`/displays/${id}/editor`} className="underline underline-offset-2">{names[index]}</Link></Fragment>)
  const large = problem?.code === "EXTENSION_DISPLAY_TOO_LARGE" && ids.length > 0
  const reason = large ? <>{links} would be too big with {version}.</> : problemMessage(error)
  return <Alert variant="error" role="alert" className="mt-4">
    <StudioIcon icon={AlertCircleIcon} aria-hidden />
    <AlertTitle>{title ?? reason}</AlertTitle>
    {(title || large || ids.length > 0) && <AlertDescription>
      {title && <p>{reason}</p>}
      {large ? <p>Remove some widgets there and publish, then update.</p> : ids.length > 0 && <p>{links}</p>}
    </AlertDescription>}
  </Alert>
}

/** Titles with how often each comes: "Train lines ×2, Container". */
function tally(titles: string[]) {
  return [...new Set(titles)].map(title => {
    const count = titles.filter(item => item === title).length
    return count > 1 ? `${title} ×${count}` : title
  }).join(", ")
}

function LifecycleDialog({ action, extension, open, onOpenChange, finalFocus, onDismissed, onDone }: {
  action: Action
  extension: InstalledExtension
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
  onDismissed: () => void
  onDone: (message: string) => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const title = extension.manifest.title
  const active = extension.activeVersion
  // A test build isn't kept once another version replaces it (HAK-600).
  const test = Boolean(extension.testBuild)
  const latest = useAvailableUpdate(extension.id)
  const impact = useExtensionImpact(extension.id)
  const displays = useDisplayNames(impact.data?.displayIds)
  const fleet = useFleet()
  const current = useInstalledPackages(extension.packageKey)
  const update = useUpdate(extension.id)
  const rollback = useRollback(extension.id)
  const remove = useRemove(extension.id)
  const mutation = action === "update" ? update : action === "rollback" ? rollback : remove
  const target = action === "update" ? latest.data?.version : extension.previousVersion
  const removal = useExtensionRemoval(extension.id, action === "remove")
  const loses = useUpdateImpact(extension.id, latest.data?.version, action === "update" && open)
  const removes = removal.data && (removal.data.displays.length > 0 || removal.data.connections.length > 0)
  const checked = action === "remove" ? removal.isSuccess : action === "update" ? loses.isSuccess && !loses.isFetching : !impact.isPending
  const changes = action === "update" && latest.data && current ? releaseChanges(current, releasePackages(latest.data)) : []
  const affects = displays.length ? displays.join(", ") : impact.isPending ? "Checking…" : "No published displays"

  /** Displays that couldn't take the new version keep the old one until they're fixed and published (HAK-463). */
  function keptBy(ids: string[], version: string) {
    if (!ids.length) return ""
    const names = ids.map(id => fleet.displays.find(display => display.id === id)?.name ?? "A display")
    return ` ${names.join(", ")} ${names.length === 1 ? "keeps" : "keep"} ${version} until fixed.`
  }

  function confirm() {
    if (action === "update" && latest.data) {
      update.mutate({ preview: latest.data, expectedVersion: active }, {
        onSuccess: result => onDone(`${title} ${latest.data!.version} is active.${test ? "" : ` ${active} is kept for rollback.`}${keptBy(result.heldDisplayIds, active)}`),
      })
    } else if (action === "rollback") {
      rollback.mutate(active, { onSuccess: result => onDone(`${title} ${extension.previousVersion} is active again.${keptBy(result.heldDisplayIds, active)}`) })
    } else if (action === "remove") {
      remove.mutate(undefined, { onSuccess: () => onDone(`${title} was removed.`) })
    }
  }

  const copy = {
    update: test ? {
      heading: `Install the published ${title} ${target}?`,
      description: "It replaces your test build.",
      confirm: latest.data?.runtimeWidening.length ? "Install and allow" : `Install ${target}`,
    } : {
      heading: `Update ${title} to ${target}?`,
      description: `You can roll back to ${active} at any time.`,
      // Only an update that widens what its code may do asks again (HAK-213).
      confirm: latest.data?.runtimeWidening.length ? "Update and allow" : `Update to ${target}`,
    },
    rollback: test ? {
      heading: `Go back to ${title} ${target}?`,
      description: "It replaces your test build, and the extension’s stored data goes back with it.",
      confirm: `Go back to ${target}`,
    } : {
      heading: `Roll back ${title} to ${target}?`,
      description: `Haku won’t install ${active} again on its own. You can allow it under Updates.`,
      confirm: `Roll back to ${target}`,
    },
    remove: {
      heading: `Remove ${title}?`,
      description: removes ? "You can’t undo this." : "This deletes its widgets from Haku.",
      confirm: "Remove",
    },
  }[action]

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!mutation.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    icon={<ExtensionIcon manifest={extension.manifest} />} title={copy.heading} description={copy.description}
    footer={<>
      <Button variant="ghost" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant={action === "remove" ? "destructive" : "jade"} loading={mutation.isPending || loses.isFetching}
        disabled={!checked || (action === "update" && !latest.data)} onClick={confirm}>{copy.confirm}</Button>
    </>}>
    {action === "update" && latest.data && <>
      <NewAccess version={latest.data.version} items={latest.data.runtimeWidening} />
      {!test && <div className="mb-6"><UpdateNotes repository={extension.repository} installed={active} target={latest.data.version} /></div>}
    </>}
    <dl className={cn("divide-y divide-haku-divider-subtle", action === "update" && "border-y border-haku-divider-subtle")}>
      {action === "update" && <Fact label="Widgets">{changes.length ? changes.join(" · ") : current ? "No changes" : "Checking…"}</Fact>}
      {action === "remove" ? <RemovalFacts removal={removal.data} failed={removal.isError} /> : <Fact label="Displays">{affects}</Fact>}
    </dl>
    {action === "update" && latest.data && <AccessRow manifest={latest.data.manifest} widened={latest.data.runtimeWidening.length > 0} />}
    {loses.data && !mutation.isError && <UpdateWarning displays={loses.data.displays} active={active} />}
    {loses.isError && !mutation.isError && <UpdateRefused error={loses.error} version={target ?? undefined} />}
    {removes && <RemovalWarning removal={removal.data} />}
    {removal.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{problemMessage(removal.error)}</AlertTitle>
    </Alert>}
    {mutation.isError && (action === "update"
      ? <UpdateRefused error={mutation.error} version={target ?? undefined} title={`The update didn’t finish. ${active} is still active.`} />
      : <Alert variant="error" role="alert" className="mt-4">
        <StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>{problemMessage(mutation.error)}</AlertTitle>
      </Alert>)}
  </ResponsiveOverlay>
}
