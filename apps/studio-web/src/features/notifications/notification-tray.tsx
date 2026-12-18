import type { ReactNode } from "react"
import { Popover } from "@base-ui/react/popover"
import { Notification02Icon as BellIcon, ArrowRight02Icon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type TrayItem = {
  id: string
  icon: IconSvgElement
  tone?: "neutral" | "attention" | "danger"
  title: string
  detail: ReactNode
  time: string
  unread?: boolean
  pinned?: boolean
  action?: { label: string; onClick: () => void }
}

/** The top-bar bell. It counts unread items; a danger item (server offline) turns the dot red. */
export function NotificationTray({ items, open, onOpenChange }: {
  items: TrayItem[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const unread = items.filter(item => item.unread).length
  const danger = items.some(item => item.tone === "danger")
  const pinned = items.filter(item => item.pinned)
  const rest = items.filter(item => !item.pinned)
  return <Popover.Root open={open} onOpenChange={next => onOpenChange?.(next)}>
    <Popover.Trigger render={<Button variant="ghost" size="icon" className="relative text-haku-secondary hover:text-haku-primary data-popup-open:bg-accent"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />}>
      <StudioIcon icon={BellIcon} strokeWidth={1.5} />
      {(unread > 0 || danger) && <span aria-hidden className={cn(
        "absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] leading-none ring-2 ring-shell",
        danger ? "bg-destructive text-white" : "bg-cta text-cta-foreground",
      )}>{danger && !unread ? "!" : unread}</span>}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-50">
        <Popover.Popup initialFocus={false} className="studio-shell-type relative flex w-[380px] max-w-[calc(100vw-16px)] origin-(--transform-origin) flex-col rounded-lg border bg-popover text-sm text-haku-primary shadow-lg/5 outline-none not-dark:bg-clip-padding">
          <div className="flex h-11 items-center justify-between border-b border-haku-divider-subtle ps-4 pe-2">
            <Popover.Title className="m-0 text-sm font-normal">Notifications</Popover.Title>
            {unread > 0 && <Button variant="ghost" size="xs" className="text-haku-secondary">Mark all read</Button>}
          </div>
          {items.length === 0 ? <div className="grid justify-items-center gap-1 px-6 py-10 text-center">
            <span className="text-haku-primary">You're all caught up</span>
            <span className="text-[13px] text-haku-tertiary">Displays waiting to pair and other things that need you show up here.</span>
          </div> : <ul className="m-0 max-h-[min(480px,var(--available-height))] list-none overflow-y-auto p-1">
            {pinned.map(item => <Row key={item.id} item={item} />)}
            {pinned.length > 0 && rest.length > 0 && <li aria-hidden className="mx-3 my-1 h-px bg-haku-divider-subtle" />}
            {rest.map(item => <Row key={item.id} item={item} />)}
          </ul>}
          <div className="flex h-10 items-center border-t border-haku-divider-subtle px-2">
            <Button variant="ghost" size="sm" className="w-full justify-between font-normal text-haku-secondary">See all activity<StudioIcon icon={ArrowRight02Icon} /></Button>
          </div>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
}

function Row({ item }: { item: TrayItem }) {
  return <li className={cn("relative flex gap-3 rounded-md px-3 py-2.5", item.unread && "bg-accent/40")}>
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
  </li>
}
