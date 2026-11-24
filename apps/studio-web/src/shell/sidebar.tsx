import { NavLink } from "react-router"
import { SidebarLeft01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { NavGroup } from "@/shell/nav"

type NavListProps = {
  groups: NavGroup[]
  /** Fixtures mark an item as current when their URL isn't the item's route. */
  activeId?: string
  counts?: Partial<Record<string, number>>
  collapsed?: boolean
  onNavigate?: () => void
}

/** Grouped navigation (Workspace, Connect, Administration) with counts. Used by the sidebar and the phone drawer. */
export function NavList({ groups, activeId, counts = {}, collapsed = false, onNavigate }: NavListProps) {
  return (
    <div className="grid gap-5">
      {groups.map(group => (
        <div key={group.id} role="group" aria-labelledby={`nav-${group.id}`}>
          <p
            id={`nav-${group.id}`}
            className={cn("mb-1.5 px-2.5 font-mono text-studio-label text-text-tertiary uppercase", collapsed && "sr-only")}
          >
            {group.label}
          </p>
          <ul className="grid gap-0.5">
            {group.items.map(item => {
              const count = counts[item.id]
              const link = (
                <NavLink
                  to={item.to}
                  onClick={onNavigate}
                  aria-label={collapsed ? item.label : undefined}
                  aria-current={activeId === item.id ? "page" : undefined}
                  className={({ isActive: routeActive }) => {
                    const isActive = routeActive || activeId === item.id
                    return (
                    cn(
                      "group/nav flex h-8 items-center gap-2.5 rounded-md px-2.5 text-text-secondary transition-colors duration-(--haku-motion-feedback) ease-haku hover:bg-state-hover hover:text-text-primary focus-ring",
                      isActive && "bg-state-selected text-text-primary",
                      collapsed && "justify-center px-0"
                    )
                    )
                  }}
                >
                  {({ isActive: routeActive }) => {
                    const isActive = routeActive || activeId === item.id
                    return (
                    <>
                      <Icon icon={item.icon} className={cn(isActive && "text-accent-text")} />
                      {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {!collapsed && count !== undefined ? (
                        <>
                          <span aria-hidden className="font-mono text-studio-caption text-text-tertiary">
                            {count}
                          </span>
                          <span className="sr-only">, {count}</span>
                        </>
                      ) : null}
                    </>
                    )
                  }}
                </NavLink>
              )
              return (
                <li key={item.id}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger render={link} />
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

type SidebarProps = NavListProps & { onToggle: () => void }

/** Haku DS · Studio / Sidebar: grouped, collapsible to an icon rail. */
export function Sidebar({ groups, activeId, counts, collapsed = false, onToggle }: SidebarProps) {
  return (
    <aside
      aria-label="Studio"
      className={cn(
        "sticky top-14 flex h-[calc(100dvh-3.5rem)] shrink-0 flex-col border-r border-border-default bg-surface-sidebar transition-[width] duration-(--haku-motion-panel-in) ease-haku",
        collapsed ? "w-14" : "w-60"
      )}
    >
      <nav aria-label="Main" className={cn("min-h-0 flex-1 overflow-y-auto py-6", collapsed ? "px-2" : "px-2")}>
        <NavList groups={groups} activeId={activeId} counts={counts} collapsed={collapsed} />
      </nav>
      <div className={cn("border-t border-border-default p-2", collapsed && "flex justify-center")}>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-m"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                onClick={onToggle}
              />
            }
          >
            <Icon icon={SidebarLeft01Icon} />
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? "Expand sidebar" : "Collapse sidebar"} <Kbd>⌘B</Kbd>
          </TooltipContent>
        </Tooltip>
      </div>
    </aside>
  )
}
