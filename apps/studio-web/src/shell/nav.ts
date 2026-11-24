import { Activity, LayoutDashboard, GitBranch, House, Image, Package, Plug, Settings, Tv, Users, type LucideIcon } from "lucide-react"

export type NavItem = {
  id: string
  label: string
  to: string
  icon: LucideIcon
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
      { id: "overview", label: "Overview", to: "/overview", icon: LayoutDashboard, ownerOnly: false, available: false },
      { id: "displays", label: "Displays", to: "/displays", icon: Tv, ownerOnly: false, available: false },
      { id: "spaces", label: "Spaces", to: "/spaces", icon: House, ownerOnly: false, available: false },
      { id: "backgrounds", label: "Backgrounds", to: "/backgrounds", icon: Image, ownerOnly: false, available: false },
    ],
  },
  {
    id: "connect",
    label: "Connect",
    items: [
      { id: "integrations", label: "Integrations", to: "/integrations", icon: Plug, ownerOnly: true, available: false },
      // The Context rules API is Owner-only. Whether Editors see the area is open until it ships.
      { id: "context-rules", label: "Context rules", to: "/context-rules", icon: GitBranch, ownerOnly: true, available: false },
      { id: "extensions", label: "Extensions", to: "/extensions", icon: Package, ownerOnly: true, available: false },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      { id: "people", label: "People", to: "/people", icon: Users, ownerOnly: true, available: false },
      { id: "activity", label: "Activity", to: "/activity", icon: Activity, ownerOnly: true, available: false },
      { id: "settings", label: "Settings", to: "/settings", icon: Settings, ownerOnly: true, available: false },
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
