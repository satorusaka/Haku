import type { IconSvgElement } from "@hugeicons/react"
import {
  Activity01Icon,
  DashboardSquare01Icon,
  GitBranchIcon,
  Home01Icon,
  Image01Icon,
  PackageIcon,
  Plug01Icon,
  Settings01Icon,
  Tv01Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons"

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
      { id: "overview", label: "Overview", to: "/overview", icon: DashboardSquare01Icon, ownerOnly: false, available: false },
      { id: "displays", label: "Displays", to: "/displays", icon: Tv01Icon, ownerOnly: false, available: true },
      { id: "spaces", label: "Spaces", to: "/spaces", icon: Home01Icon, ownerOnly: false, available: false },
      { id: "backgrounds", label: "Backgrounds", to: "/backgrounds", icon: Image01Icon, ownerOnly: false, available: false },
    ],
  },
  {
    id: "connect",
    label: "Connect",
    items: [
      { id: "integrations", label: "Integrations", to: "/integrations", icon: Plug01Icon, ownerOnly: true, available: false },
      // The Context rules API is Owner-only. Whether Editors see the area is open until it ships.
      { id: "context-rules", label: "Context rules", to: "/context-rules", icon: GitBranchIcon, ownerOnly: true, available: false },
      { id: "extensions", label: "Extensions", to: "/extensions", icon: PackageIcon, ownerOnly: true, available: false },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      { id: "people", label: "People", to: "/people", icon: UserMultipleIcon, ownerOnly: true, available: false },
      { id: "activity", label: "Activity", to: "/activity", icon: Activity01Icon, ownerOnly: true, available: false },
      { id: "settings", label: "Settings", to: "/settings", icon: Settings01Icon, ownerOnly: true, available: false },
    ],
  },
]

/** The groups and items this account should see. */
export function visibleNav(role: "owner" | "editor", { includeUnavailable = false } = {}) {
  return navGroups
    .map(group => ({
      ...group,
      items: group.items.filter(item => (includeUnavailable || item.available) && (role === "owner" || !item.ownerOnly)),
    }))
    .filter(group => group.items.length > 0)
}
