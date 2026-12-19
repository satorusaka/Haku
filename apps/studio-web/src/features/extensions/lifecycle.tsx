import { AlertCircleIcon, Alert02Icon, ArrowTurnBackwardIcon, Delete02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { useId, useRef, useState } from "react"
import { useFleet } from "@/api/queries"
import { problemMessage } from "@/api/errors"
import { ActionMenu } from "@/components/haku/action-menu"
import { DetailRow } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { MenuItem } from "@/components/ui/menu"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import {
  releaseChanges, releaseWidgets, useExtensionImpact, useInstalledWidgets, useAvailableUpdate, useRemove, useRollback, useUpdate,
  type InstalledExtension,
} from "./data"
import { RuntimePermissions } from "./runtime-permissions"

type Action = "update" | "rollback" | "remove"

/** Display names for ids, from the fleet the Owner can see. */
function useDisplayNames(ids: string[] | undefined) {
  const fleet = useFleet()
  return (ids ?? []).map(id => fleet.displays.find(display => display.id === id)?.name ?? "A display")
}

/** "Update now" for an update that waits: the same checked update dialog as the actions menu. */
export function UpdateNowButton({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const update = useAvailableUpdate(extension.id)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={trigger} variant="jade" size="sm" loading={update.isPending} disabled={!update.data}
      onClick={() => { setShown(true); setOpen(true) }}>{update.data ? `Update to ${update.data.version}` : "Update"}</Button>
    {shown && <LifecycleDialog action="update" extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setShown(false)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

/** Update, roll back or remove an installed extension (K30–K34). Each switches in one step and reports back through onDone. */
export function ExtensionActions({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const update = useAvailableUpdate(extension.id).data
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function show(next: Action) { setAction(next); setOpen(true) }
  return <>
    <ActionMenu label={`${extension.manifest.title} actions`} variant="ghost" triggerRef={trigger}>
      {update && <MenuItem onClick={() => show("update")}><StudioIcon icon={ReloadIcon} aria-hidden />Update to {update.version}</MenuItem>}
      {extension.previousVersion && <MenuItem onClick={() => show("rollback")}>
        <StudioIcon icon={ArrowTurnBackwardIcon} aria-hidden />Roll back to {extension.previousVersion}
      </MenuItem>}
      <MenuItem variant="destructive" onClick={() => show("remove")}><StudioIcon icon={Delete02Icon} aria-hidden />Remove</MenuItem>
    </ActionMenu>
    {action && <LifecycleDialog key={action} action={action} extension={extension} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setAction(null)}
      onDone={message => { setOpen(false); onDone(message) }} />}
  </>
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
        onSuccess: result => onDone(`${title} ${latest.data!.version} is active. ${active} is kept for rollback.${keptBy(result.heldDisplayIds, active)}`),
      })
    } else if (action === "rollback") {
      rollback.mutate(active, { onSuccess: result => onDone(`${title} ${extension.previousVersion} is active again.${keptBy(result.heldDisplayIds, active)}`) })
    } else if (action === "remove") {
      remove.mutate(undefined, { onSuccess: () => onDone(`${title} was removed.`) })
    }
  }

  const wideningHeading = useId()
  const copy = {
    update: {
      heading: `Update ${title} to ${target}?`,
      description: `Haku checks the new release first, then switches in one step. If anything fails, ${active} stays active.`,
      // Only an update that widens what its code may do asks again (HAK-213).
      confirm: latest.data?.runtimeWidening.length ? "Update and allow" : `Update to ${target}`,
    },
    rollback: {
      heading: `Roll back ${title} to ${target}?`,
      description: `Switches back in one step. Widgets keep their bindings and displays update without republishing. Haku won’t install ${active} again on its own; you can allow it again under Updates.`,
      confirm: `Roll back to ${target}`,
    },
    remove: {
      heading: `Remove ${title}?`,
      description: "Removing it deletes its widgets from Haku. Nothing can use it afterwards.",
      confirm: "Remove",
    },
  }[action]

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!mutation.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title={copy.heading} description={copy.description}
    footer={<>
      <Button variant="ghost" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant={action === "remove" ? "destructive" : "jade"} loading={mutation.isPending}
        disabled={blocked || impact.isPending || (action === "update" && !latest.data)} onClick={confirm}>{copy.confirm}</Button>
    </>}>
    <dl className="-mx-4">
      {action === "update" && <>
        <DetailRow label="Compatibility" meta="Needs Haku Server 1"><StatusBadge tone="positive">Compatible</StatusBadge></DetailRow>
        <DetailRow label="Changes">{changes.length ? changes.join(" · ") : current ? "No widget changes" : "Checking…"}</DetailRow>
      </>}
      <DetailRow label={action === "remove" ? "Used by" : "Affects"}>{affects}</DetailRow>
      {action === "remove" && <DetailRow label="Connections">{connections.length ? connections.map(connection => connection.name).join(", ") : "None"}</DetailRow>}
      {action !== "remove" && <DetailRow label="Bindings" meta="Resource IDs don’t change">Kept</DetailRow>}
      {action === "update" && <DetailRow label="Rollback" meta="Roll back from Installed any time">{active} is kept</DetailRow>}
    </dl>
    {action === "update" && latest.data?.runtimeWidening.length ? <section aria-labelledby={wideningHeading} className="mt-4">
      <h3 id={wideningHeading} className="text-sm text-haku-primary">New in {target}</h3>
      <ul className="mt-2 overflow-hidden rounded-lg border border-haku-divider-subtle">
        {latest.data.runtimeWidening.map(item => <li key={item.text}
          className="border-b border-haku-divider-subtle px-4 py-2.5 text-sm text-haku-primary last:border-b-0">{item.text}</li>)}
      </ul>
    </section> : action === "update" && latest.data?.manifest.runtime
      ? <p className="mt-4 text-sm text-haku-secondary">This update asks for nothing new.</p> : null}
    {action === "update" && latest.data && <RuntimePermissions manifest={latest.data.manifest} />}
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
