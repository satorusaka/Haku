import { Ellipsis } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { Button } from "@/components/ui/button"
import { Menu, MenuPopup, MenuTrigger } from "@/components/ui/menu"

export function ActionMenu({ label, triggerRef, children }: {
  label: string
  triggerRef?: Ref<HTMLButtonElement>
  children: ReactNode
}) {
  return <Menu>
    <MenuTrigger ref={triggerRef} render={<Button variant="outline" size="icon" aria-label={label} />}>
      <Ellipsis aria-hidden />
    </MenuTrigger>
    <MenuPopup align="end">{children}</MenuPopup>
  </Menu>
}
