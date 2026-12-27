import { useState, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"
import {
  Notification02Icon as BellIcon, ArrowRight02Icon, Tv02Icon as DisplayIcon, PuzzleIcon, WifiDisconnected01Icon,
  CheckmarkCircle02Icon, ServerStack01Icon, PlugSocketIcon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { formatDisplayRequestCode, type V1Notification } from "@haku/contracts"
import { studioApi, type NotificationFeed } from "@/api/client"
import { keys, useNotifications, useServerReady } from "@/api/queries"
import { useStudioStreamState } from "@/api/studio-stream"
import { StudioIcon } from "@/components/haku/icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { screenShort } from "@/features/displays/screen-labels"
import { cn } from "@/lib/utils"
import { useIsOwner } from "@/session/session"

export type TrayItem = {
  id: string
  icon: IconSvgElement
  tone?: "neutral" | "attention" | "danger"
  title: string
  detail: ReactNode
  /** Short time: "Now", "2m", "3h", "Tue", "17 Dec". */
  time: string
  unread?: boolean
  pinned?: boolean
  /** Where the row leads when clicked. */
  to?: string
  action?: { label: string; onClick: () => void }
}

/** The top-bar bell. It counts unread items; a danger item (server offline) turns the badge red. */
export function NotificationTray({ items, open, onOpenChange, onMarkAllRead, activity }: {
  items: TrayItem[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onMarkAllRead?: () => void
  /** Where See all activity leads; left out for Editors, who have no Activity page. */
  activity?: string
}) {
  const unread = items.filter(item => item.unread).length
  const danger = items.some(item => item.tone === "danger")
  const pinned = items.filter(item => item.pinned)
  const rest = items.filter(item => !item.pinned)
  const close = () => onOpenChange?.(false)
  return <Popover open={open} onOpenChange={next => onOpenChange?.(next)}>
    <PopoverTrigger render={<Button variant="ghost" size="icon" className="relative text-haku-secondary hover:text-haku-primary data-popup-open:bg-accent"
      aria-label={danger ? "Notifications, server offline" : unread ? `Notifications, ${unread} unread` : "Notifications"} />}>
      <StudioIcon icon={BellIcon} strokeWidth={1.5} />
      {(unread > 0 || danger) && <Badge aria-hidden variant={danger ? "destructive" : "default"} size="sm" className={cn(
        "absolute -top-0.5 -right-0.5 h-4 min-w-4 rounded-full px-1 font-mono text-[10px] leading-none ring-2 ring-shell sm:h-4 sm:min-w-4 sm:text-[10px]",
        !danger && "bg-cta text-cta-foreground",
      )}>{danger && !unread ? "!" : unread > 9 ? "9+" : unread}</Badge>}
    </PopoverTrigger>
    {/* The tray lays out its own header, list and footer edge to edge, so the popup's viewport padding is removed. */}
    <PopoverPopup side="bottom" align="end" sideOffset={8} initialFocus={false}
      className="studio-shell-type w-[380px] max-w-[calc(100vw-16px)] text-sm text-haku-primary *:data-[slot=popover-viewport]:p-0">
          <div className="flex h-11 items-center justify-between border-b border-haku-divider-subtle ps-4 pe-2">
            <PopoverTitle className="m-0 text-sm font-normal">Notifications</PopoverTitle>
            {unread > 0 && onMarkAllRead && <Button variant="ghost" size="xs" className="text-haku-secondary" onClick={onMarkAllRead}>Mark all read</Button>}
          </div>
          {items.length === 0 ? <div className="grid justify-items-center gap-1 px-6 py-10 text-center">
            <span className="text-haku-primary">You’re all caught up</span>
            <span className="text-[13px] text-haku-tertiary">Screens waiting to be added and other things that need you show up here.</span>
          </div> : <ul aria-label="Notifications" className="m-0 max-h-[min(480px,var(--available-height))] list-none overflow-y-auto p-1">
            {pinned.map(item => <Row key={item.id} item={item} onNavigate={close} />)}
            {pinned.length > 0 && rest.length > 0 && <li aria-hidden className="mx-3 my-1 h-px bg-haku-divider-subtle" />}
            {rest.map(item => <Row key={item.id} item={item} onNavigate={close} />)}
          </ul>}
          {activity && <div className="flex h-10 items-center border-t border-haku-divider-subtle px-2">
            <Button variant="ghost" size="sm" className="w-full justify-between font-normal text-haku-secondary" render={<Link to={activity} onClick={close} />}>
              See all activity<StudioIcon icon={ArrowRight02Icon} />
            </Button>
          </div>}
    </PopoverPopup>
  </Popover>
}

function Row({ item, onNavigate }: { item: TrayItem; onNavigate: () => void }) {
  const body = <>
    <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-haku-divider bg-haku-raised",
      item.tone === "attention" && "border-cta/40 bg-cta/10 text-cta",
      item.tone === "danger" && "border-destructive/40 bg-destructive/10 text-destructive-foreground",
      (!item.tone || item.tone === "neutral") && "text-haku-secondary")}>
      <StudioIcon icon={item.icon} strokeWidth={1.5} className="size-4" />
    </span>
    <div className="grid min-w-0 flex-1 gap-0.5">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] text-haku-primary">{item.title}</span>
        <span className="shrink-0 font-mono text-[11px] text-haku-tertiary">{item.time}</span>
      </div>
      <div className="text-[12.5px] leading-[18px] text-haku-secondary">{item.detail}</div>
      {item.action && <div className="pt-1.5"><Button variant={item.tone === "attention" ? "jade" : "outline"} size="xs" onClick={item.action.onClick}>{item.action.label}</Button></div>}
    </div>
    {item.unread && <span aria-label="Unread" className="absolute top-[22px] left-1 size-1.5 rounded-full bg-cta" />}
  </>
  const rowClass = cn("relative flex gap-3 rounded-md px-3 py-2.5", item.unread && "bg-accent/40")
  return <li>{item.to && !item.action
    ? <Link to={item.to} onClick={onNavigate} className={cn(rowClass, "outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link>
    : <div className={rowClass}>{body}</div>}</li>
}

/** "Now", "2m", "3h", then the weekday within a week, then "17 Dec". */
export function trayTime(at: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000)
  if (minutes < 1) return "Now"
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  const date = new Date(at)
  if (minutes < 6 * 24 * 60) return date.toLocaleDateString(undefined, { weekday: "short" })
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

const extensionsPage = (extension: { repository: string }) => `/extensions/${extension.repository}`

/** Why an update waits for the Owner, in the tray's words. */
export function updateReason(reason: Extract<V1Notification, { kind: "extensionUpdateAvailable" }>["reason"]) {
  switch (reason) {
    case "major": return "A new major version can change how it works, so it waits for you."
    case "minor": return "Only fixes update on their own. This one adds features, so it waits for you."
    case "permissions": return "It asks for more access, so it waits for you to allow it."
    case "settings": return "It changes the connection’s settings, so it waits for you."
    case "releaseChanged": return "The release changed on GitHub after Haku first saw it. Check it before updating."
    case "releaseRemoved": return "The release was deleted on GitHub after Haku found it. Nothing changed here."
    case "refused": return "Haku couldn’t switch to it. The current version keeps running."
    default: return "Your update rule is Notify me. Review it in Extensions."
  }
}

/** The server sends facts; Studio writes the words. */
export function trayItem(notification: V1Notification, review: (code: string) => void, owner: boolean): TrayItem {
  const base = { id: notification.id, unread: notification.unread, time: trayTime(notification.at) }
  const time = (at: string) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  switch (notification.kind) {
    case "displayRequest": {
      const { request } = notification
      return { ...base, icon: DisplayIcon, tone: "attention", title: "A new screen wants to be added",
        detail: <>Code <span className="font-mono text-haku-primary">{formatDisplayRequestCode(request.code)}</span> · {screenShort(request.screen)} · {request.client.browser} on {request.client.os}</>,
        action: owner ? { label: "Review", onClick: () => review(request.code) } : undefined }
    }
    case "displayPaired":
      return { ...base, icon: CheckmarkCircle02Icon, title: `${notification.display.name} paired`, to: `/displays/${notification.display.id}`,
        detail: notification.code ? <>Added from code <span className="font-mono">{formatDisplayRequestCode(notification.code)}</span>.</> : "A screen was paired." }
    case "displayOffline":
      return { ...base, icon: WifiDisconnected01Icon, title: `${notification.display.name} went offline`, to: `/displays/${notification.display.id}`,
        detail: `Last seen ${time(notification.lastSeenAt)}. It keeps showing its saved pages.` }
    case "extensionUpdated":
      return { ...base, icon: PuzzleIcon, title: `${notification.extension.label} updated to ${notification.to}`, to: owner ? extensionsPage(notification.extension) : undefined,
        detail: `Updated automatically from ${notification.from}.` }
    case "extensionRolledBack":
      return { ...base, icon: PuzzleIcon, tone: "attention", title: `${notification.extension.label} rolled back to ${notification.to}`, to: owner ? extensionsPage(notification.extension) : undefined,
        detail: `${notification.from} stopped its connections working, so Haku went back and won’t install ${notification.from} again.` }
    case "extensionUpdateAvailable":
      return { ...base, icon: PuzzleIcon, tone: notification.reason ? "attention" : undefined,
        title: notification.reason === "releaseRemoved" ? `${notification.extension.label} ${notification.version} was withdrawn`
          : `${notification.extension.label} ${notification.version} is available`,
        to: owner ? extensionsPage(notification.extension) : undefined, detail: updateReason(notification.reason) }
    case "extensionOutdated":
      return { ...base, icon: PuzzleIcon, tone: "attention", title: `${notification.extension.label} needs an update`,
        to: owner ? extensionsPage(notification.extension) : undefined, detail: `Some of its widgets in ${notification.version.split("+")[0]} don’t work with this version of Haku.` }
    case "extensionBlocked":
      return { ...base, icon: PuzzleIcon, tone: "attention", title: `${notification.extension.label} is blocked`,
        to: owner ? extensionsPage(notification.extension) : undefined, detail: `Haku stopped it. ${notification.reason}` }
    case "extensionBuildWaiting":
      // One that isn't installed yet has no page, so its Review is with the computers.
      return { ...base, icon: PuzzleIcon, tone: "attention", title: `${notification.extension.label} ${notification.first ? "is ready to try" : "needs new access"}`,
        to: owner ? notification.first ? "/extensions/sources" : extensionsPage(notification.extension) : undefined,
        detail: notification.first ? `The build from ${notification.computer} waits for you to install it.` : `The newest build from ${notification.computer} waits for you to allow it.` }
    case "displayHeldBack":
      return { ...base, icon: DisplayIcon, tone: "attention", title: `${notification.display.name} kept ${notification.widget.label} ${notification.kept}`,
        to: `/displays/${notification.display.id}/editor`,
        detail: notification.problem ? `${notification.latest} needs a change: ${notification.problem.message}` : `Open it and publish to use ${notification.latest}.` }
    case "integrationDisconnected":
      return { ...base, icon: PlugSocketIcon, title: `${notification.integration.name} disconnected`, to: owner ? `/integrations/${notification.integration.id}` : undefined,
        detail: "Widgets using it show as unavailable until it reconnects." }
  }
}

/** The tray as Studio shows it: the server's feed, with Studio's own pinned row while the server is offline. */
export function LiveNotificationTray() {
  const owner = useIsOwner()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const feed = useNotifications()
  const stream = useStudioStreamState()
  const ready = useServerReady(stream === "offline")
  const markRead = useMutation({
    mutationFn: (readThrough: string) => studioApi.markNotificationsRead(readThrough),
    onMutate: () => client.setQueryData<NotificationFeed>(keys.notifications, data => data && {
      ...data, unreadCount: 0, items: data.items.map(item => ({ ...item, unread: false })),
    }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.notifications }),
  })
  const review = (code: string) => {
    setOpen(false)
    navigate(`/displays/add?code=${encodeURIComponent(code)}`)
  }
  // Server offline once the live connection dropped and the server doesn't answer its health check either.
  const offline = stream === "offline" && ready.data === false
  const items: TrayItem[] = [
    ...(offline ? [{ id: "server-offline", icon: ServerStack01Icon, tone: "danger" as const, pinned: true, title: "Server offline",
      detail: "Studio can’t reach Haku. Changes wait until it’s back. Retrying…", time: "Now" }] : []),
    ...(feed.data?.items ?? []).map(item => trayItem(item, review, owner)),
  ]
  const newest = feed.data?.items.reduce<string | null>((latest, item) => !latest || item.at > latest ? item.at : latest, null)
  return <NotificationTray items={items} open={open} onOpenChange={setOpen} activity={owner ? "/activity" : undefined}
    onMarkAllRead={newest ? () => markRead.mutate(newest) : undefined} />
}
