import { ArrowRight02Icon, QrCode01Icon, Settings02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { Link } from "react-router"
import type { Display } from "@/api/client"
import { ActionMenu } from "@/components/haku/action-menu"
import { MenuItem, MenuLinkItem } from "@/components/ui/menu"
import { DisplaySettingsSheet } from "./display-settings-sheet"

export function DisplayRowActions({ display, isOwner, onPair }: {
  display: Display
  isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [settings, setSettings] = useState(false)
  return <><ActionMenu label={`Actions for ${display.name}`} triggerRef={trigger}>
    <MenuLinkItem render={<Link to={`/displays/${display.id}`} />}>
      <span className="flex-1">View display details</span><StudioIcon icon={ArrowRight02Icon} />
    </MenuLinkItem>
    <MenuItem closeOnClick onClick={() => setSettings(true)}><StudioIcon icon={Settings02Icon} />Display settings</MenuItem>
    <MenuItem disabled={!isOwner} onClick={() => onPair(display, trigger.current)}>
      <StudioIcon icon={QrCode01Icon} />Pair display
      {!isOwner && <span className="ms-auto text-xs">Owner only</span>}
    </MenuItem>
  </ActionMenu>
  <DisplaySettingsSheet displayId={display.id} displayName={display.name} open={settings} onOpenChange={setSettings} />
  </>
}
