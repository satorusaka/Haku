import { MoreHorizontalIcon as EllipsisIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import type { ReactNode, Ref } from "react"
import { Button } from "@/components/ui/button"
import { Menu, MenuPopup, MenuTrigger } from "@/components/ui/menu"

export function ActionMenu({ label, triggerRef, variant = "outline", children }: {
  label: string
  variant?: "outline" | "ghost"
  triggerRef?: Ref<HTMLButtonElement>
  children: ReactNode
}) {
  return <Menu>
    <MenuTrigger ref={triggerRef} render={<Button variant={variant} size="icon" aria-label={label} />}>
      <StudioIcon icon={EllipsisIcon} aria-hidden />
    </MenuTrigger>
    <MenuPopup align="end">{children}</MenuPopup>
  </Menu>
}
