import type { ReactElement, ReactNode } from "react"
import { cloneElement } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useIsOwner } from "@/session/session"

/** Renders its children only for the Owner. Use for Owner-only areas, which Editors never see. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  return useIsOwner() ? <>{children}</> : null
}

type OwnerActionProps = {
  /** A Button (or other Base UI control) that only the Owner can use. */
  children: ReactElement<{ disabled?: boolean; focusableWhenDisabled?: boolean }>
  /** What the action does, for the tooltip ("pair displays"). */
  action: string
}

/**
 * On shared screens, Owner-only actions stay visible but disabled for Editors, with a tooltip that
 * names the Owner. The account API doesn't return the Owner's name, so the tooltip says "the Owner".
 */
export function OwnerAction({ children, action }: OwnerActionProps) {
  const isOwner = useIsOwner()
  if (isOwner) return children
  return (
    <Tooltip>
      <TooltipTrigger render={cloneElement(children, { disabled: true, focusableWhenDisabled: true })} />
      <TooltipContent>Only the Owner can {action}.</TooltipContent>
    </Tooltip>
  )
}
