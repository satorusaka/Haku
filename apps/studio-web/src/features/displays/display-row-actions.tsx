import { MoreVerticalIcon as EllipsisVerticalIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef } from "react"
import { Link } from "react-router"
import type { Display } from "@/api/client"
import { Button } from "@/components/ui/button"
import { Menu, MenuItem, MenuLinkItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"

export function DisplayRowActions({ display, isOwner, onPair }: {
  display: Display
  isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return <Menu>
    <MenuTrigger render={<Button ref={trigger} variant="ghost" size="icon" aria-label={`Actions for ${display.name}`} />}>
      <StudioIcon icon={EllipsisVerticalIcon} aria-hidden />
    </MenuTrigger>
    <MenuPopup align="end">
      <MenuLinkItem render={<Link to={`/displays/${display.id}`} />}>View display details</MenuLinkItem>
      <MenuItem disabled={!isOwner} onClick={() => onPair(display, trigger.current)}>
        Pair display
        {!isOwner && <span className="ms-auto text-xs">Owner only</span>}
      </MenuItem>
    </MenuPopup>
  </Menu>
}
