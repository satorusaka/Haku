import {
  Activity01Icon as ActivityIcon,
  LayoutDashboardIcon as DashboardIcon,
  GitBranchIcon as BranchIcon,
  Home01Icon as HomeIcon,
  Image01Icon as ImageIcon,
  Package01Icon as PackageIcon,
  Plug01Icon as PlugIcon,
  Settings01Icon as SettingsIcon,
  Tv02Icon as DisplayIcon,
  UserMultiple02Icon as UsersIcon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

export type NavItem = {
  id: string
  label: string
  to: string
  icon: IconSvgElement
  /** Editors never see Owner-only areas (direction.md; ADR-015). */
  ownerOnly: boolean
  /** Built in the new Studio. Until then the live UI hides it (D3); fixtures show it for review. */
  available: boolean
}

export type NavGroup = { id: string; label: string; items: NavItem[] }

export const navGroups: NavGroup[] = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { id: "overview", label: "Overview", to: "/overview", icon: DashboardIcon, ownerOnly: false, available: false },
      { id: "displays", label: "Displays", to: "/displays", icon: DisplayIcon, ownerOnly: false, available: false },
      { id: "spaces", label: "Spaces", to: "/spaces", icon: HomeIcon, ownerOnly: false, available: false },
      { id: "backgrounds", label: "Backgrounds", to: "/backgrounds", icon: ImageIcon, ownerOnly: false, available: false },
    ],
  },
  {
    id: "connect",
    label: "Connect",
    items: [
      { id: "integrations", label: "Integrations", to: "/integrations", icon: PlugIcon, ownerOnly: true, available: false },
      // The Context rules API is Owner-only. Whether Editors see the area is open until it ships.
      { id: "context-rules", label: "Context rules", to: "/context-rules", icon: BranchIcon, ownerOnly: true, available: false },
      { id: "extensions", label: "Extensions", to: "/extensions", icon: PackageIcon, ownerOnly: true, available: false },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      { id: "people", label: "People", to: "/people", icon: UsersIcon, ownerOnly: true, available: false },
      { id: "activity", label: "Activity", to: "/activity", icon: ActivityIcon, ownerOnly: true, available: false },
      { id: "settings", label: "Settings", to: "/settings", icon: SettingsIcon, ownerOnly: true, available: false },
    ],
  },
]

/** The groups and items this account should see. */
export function visibleNav(groups: NavGroup[], role: "owner" | "editor", includeUnavailable = false) {
  return groups
    .map(group => ({
      ...group,
      items: group.items.filter(item => (includeUnavailable || item.available) && (role === "owner" || !item.ownerOnly)),
    }))
    .filter(group => group.items.length > 0)
}
