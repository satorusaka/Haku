import { ArrowRight02Icon, QrCode01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef } from "react"
import { Link } from "react-router"
import type { Display } from "@/api/client"
import { ActionMenu } from "@/components/haku/action-menu"
import { MenuItem, MenuLinkItem } from "@/components/ui/menu"

export function DisplayRowActions({ display, isOwner, onPair }: {
  display: Display
  isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return <ActionMenu label={`Actions for ${display.name}`} triggerRef={trigger}>
    <MenuLinkItem render={<Link to={`/displays/${display.id}`} />}>
      <span className="flex-1">View display details</span><StudioIcon icon={ArrowRight02Icon} />
    </MenuLinkItem>
    <MenuItem disabled={!isOwner} onClick={() => onPair(display, trigger.current)}>
      <StudioIcon icon={QrCode01Icon} />Pair display
      {!isOwner && <span className="ms-auto text-xs">Owner only</span>}
    </MenuItem>
  </ActionMenu>
}
