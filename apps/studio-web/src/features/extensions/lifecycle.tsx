import { AlertCircleIcon, Alert02Icon, ArrowDown01Icon, ArrowTurnBackwardIcon, Delete02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { useId, useRef, useState, type ReactNode } from "react"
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
  releaseChanges, releaseWidgets, useExtensionImpact, useInstalledWidgets, useAvailableUpdate, useRemove, useRollback, useUpdate,
  type InstalledExtension,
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
  const current = useInstalledWidgets(extension.packageKey)
  const update = useUpdate(extension.id)
  const rollback = useRollback(extension.id)
  const remove = useRemove(extension.id)
  const mutation = action === "update" ? update : action === "rollback" ? rollback : remove
  const target = action === "update" ? latest.data?.version : extension.previousVersion
  const connections = impact.data?.connections ?? []
  const blocked = action === "remove" && Boolean(impact.data && (impact.data.displayIds.length || connections.length))
  const changes = action === "update" && latest.data && current ? releaseChanges(current, releaseWidgets(latest.data.widgets.map(widget => widget.package)).widgets) : []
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
      description: "This deletes its widgets from Haku.",
      confirm: "Remove",
    },
  }[action]

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!mutation.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    icon={<ExtensionIcon manifest={extension.manifest} />} title={copy.heading} description={copy.description}
    footer={<>
      <Button variant="ghost" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant={action === "remove" ? "destructive" : "jade"} loading={mutation.isPending}
        disabled={blocked || impact.isPending || (action === "update" && !latest.data)} onClick={confirm}>{copy.confirm}</Button>
    </>}>
    {action === "update" && latest.data && <>
      <NewAccess version={latest.data.version} items={latest.data.runtimeWidening} />
      {!test && <div className="mb-6"><UpdateNotes repository={extension.repository} installed={active} target={latest.data.version} /></div>}
    </>}
    <dl className={cn("divide-y divide-haku-divider-subtle", action === "update" && "border-y border-haku-divider-subtle")}>
      {action === "update" && <Fact label="Widgets">{changes.length ? changes.join(" · ") : current ? "No changes" : "Checking…"}</Fact>}
      <Fact label={action === "remove" ? "Used by" : "Displays"}>{affects}</Fact>
      {action === "remove" && <Fact label="Connections">{connections.length ? connections.map(connection => connection.name).join(", ") : "None"}</Fact>}
    </dl>
    {action === "update" && latest.data && <AccessRow manifest={latest.data.manifest} widened={latest.data.runtimeWidening.length > 0} />}
    {blocked && <Alert variant="error" className="mt-4">
      <StudioIcon icon={Alert02Icon} aria-hidden />
      <AlertTitle>{displays.length ? "Can’t remove while a display uses it." : "Can’t remove while it has connections."}</AlertTitle>
      <AlertDescription>{[
        displays.length && `Remove its widgets from ${displays.join(", ")} and publish.`,
        connections.length && `Retire ${connections.map(connection => connection.name).join(", ")} in Integrations.`,
      ].filter(Boolean).join(" ")} Then try again.</AlertDescription>
    </Alert>}
    {mutation.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{action === "update" ? `The update didn’t finish. ${active} is still active.` : problemMessage(mutation.error)}</AlertTitle>
      {action === "update" && <AlertDescription>{problemMessage(mutation.error)}</AlertDescription>}
    </Alert>}
  </ResponsiveOverlay>
}
