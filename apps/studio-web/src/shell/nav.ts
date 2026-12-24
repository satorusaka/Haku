import {
  Activity01Icon as ActivityIcon,
  LayoutDashboardIcon as DashboardIcon,
  Home01Icon as HomeIcon,
  Image01Icon as ImageIcon,
  PuzzleIcon as PackageIcon,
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
  /** Pages inside this section, shown as sub-items under it while it's open. Their ids read `<section>/<page>`. */
  children?: NavSubItem[]
}

export type NavSubItem = { id: string; label: string; to: string }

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
      { id: "integrations", label: "Integrations", to: "/integrations", icon: PlugIcon, ownerOnly: true, available: false, children: [
        { id: "integrations/connected", label: "Connected", to: "/integrations-mock/connected" },
        { id: "integrations/add", label: "Add integration", to: "/integrations-mock/add" },
      ] },
      { id: "extensions", label: "Extensions", to: "/extensions", icon: PackageIcon, ownerOnly: true, available: false, children: [
        { id: "extensions/discover", label: "Discover", to: "/extensions" },
        { id: "extensions/installed", label: "Installed", to: "/extensions/installed" },
        { id: "extensions/updates", label: "Updates", to: "/extensions/updates" },
        { id: "extensions/sources", label: "Sources", to: "/extensions/sources" },
      ] },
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
