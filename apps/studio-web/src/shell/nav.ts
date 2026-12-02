import {
  PulseIcon as ActivityIcon,
  SquaresFourIcon as DashboardIcon,
  HouseIcon as HomeIcon,
  ImageIcon,
  PuzzlePieceIcon as ExtensionsIcon,
  PlugIcon,
  GearSixIcon as SettingsIcon,
  TelevisionSimpleIcon as DisplayIcon,
  UsersIcon,
} from "@phosphor-icons/react"
import type { StudioGlyph } from "@/components/haku/icon"

export type NavItem = {
  id: string
  label: string
  to: string
  icon: StudioGlyph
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
      { id: "extensions", label: "Extensions", to: "/extensions", icon: ExtensionsIcon, ownerOnly: true, available: false },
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
