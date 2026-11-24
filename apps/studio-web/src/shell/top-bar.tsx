import type { ReactNode } from "react"
import { Link } from "react-router"
import { Logout01Icon, Moon02Icon, Notification01Icon, SidebarLeft01Icon, Sun03Icon } from "@hugeicons/core-free-icons"

import { Breadcrumb, type Crumb } from "@/components/haku/breadcrumb"
import { HakuMark } from "@/components/haku/logo"
import { ServerStatusBadge, type ServerStatus } from "@/components/haku/server-status"
import { Icon } from "@/components/icon"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { initials, useSession } from "@/session/session"
import { useTheme } from "@/theme/theme"

function AccountMenu() {
  const { account, signOut } = useSession()
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-m" className="rounded-full" aria-label={`Account: ${account.username}`} />}
      >
        <Avatar size="sm">
          <AvatarFallback>{initials(account.username)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <span className="block truncate text-studio-body text-text-primary">{account.username}</span>
            <span className="block text-studio-caption text-text-secondary">{account.role === "owner" ? "Owner" : "Editor"}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          <Icon icon={theme === "dark" ? Sun03Icon : Moon02Icon} />
          Switch to {theme === "dark" ? "light" : "dark"} theme
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <Icon icon={Logout01Icon} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type TopBarProps = {
  /** "sidebar": logo in the 240 px sidebar column. "editor": logo, divider and title, no sidebar. "compact": phones. */
  variant: "sidebar" | "editor" | "compact"
  crumbs: Crumb[]
  workspaceName: string
  serverStatus: ServerStatus
  /** Notifications have no API yet; shown only in fixtures for review (D3). */
  showNotifications?: boolean
  onOpenNav?: () => void
  navOpen?: boolean
  /** The logo column follows the sidebar's width. */
  sidebarCollapsed?: boolean
  /** Extra controls (editor actions) before the status. */
  children?: ReactNode
}

/** Haku DS · Studio / Top bar, Top bar · No sidebar and Top bar · Compact. */
export function TopBar({ variant, crumbs, workspaceName, serverStatus, showNotifications = false, onOpenNav, navOpen, sidebarCollapsed = false, children }: TopBarProps) {
  const notifications = showNotifications ? (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-m" aria-label="Notifications" />}>
        <Icon icon={Notification01Icon} />
      </TooltipTrigger>
      <TooltipContent>Notifications</TooltipContent>
    </Tooltip>
  ) : null

  if (variant === "compact") {
    return (
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border-default bg-surface-canvas px-2">
        <Button variant="ghost" size="icon-m" aria-label="Open navigation" aria-expanded={navOpen} onClick={onOpenNav}>
          <Icon icon={SidebarLeft01Icon} size={20} />
        </Button>
        <Link to="/displays" className="flex min-w-0 items-center gap-2.5 rounded-md text-text-primary focus-ring">
          <HakuMark />
          <span className="truncate">{workspaceName}</span>
        </Link>
        <div className="ml-auto flex items-center gap-1">
          {notifications}
          <AccountMenu />
        </div>
      </header>
    )
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center border-b border-border-default bg-surface-canvas">
      <div
        className={cn(
          "flex h-full shrink-0 items-center gap-2.5 px-4",
          // Sketch draws a short 20 px divider between the logo column and the breadcrumb, not a full-height rule.
          variant === "sidebar" && "relative transition-[width] duration-(--haku-motion-panel-in) ease-haku after:absolute after:top-1/2 after:right-0 after:h-5 after:w-px after:-translate-y-1/2 after:bg-border-default",
          variant === "sidebar" && (sidebarCollapsed ? "w-14 justify-center px-0" : "w-60"),
          variant === "editor" && "pr-0"
        )}
      >
        <Link
          to="/displays"
          aria-label={sidebarCollapsed ? "Haku" : undefined}
          className="flex items-center gap-2.5 rounded-md text-studio-subheading text-text-primary focus-ring"
        >
          <HakuMark />
          {sidebarCollapsed ? null : <span>Haku</span>}
        </Link>
      </div>
      {variant === "editor" ? <span aria-hidden className="mx-4 h-5 w-px bg-border-default" /> : null}
      <Breadcrumb items={crumbs} className={cn("flex-1", variant === "sidebar" && "px-4")} />
      <div className="flex shrink-0 items-center gap-2 px-4">
        {children}
        <ServerStatusBadge status={serverStatus} />
        {notifications}
        <AccountMenu />
      </div>
    </header>
  )
}
