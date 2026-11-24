import type { ComponentProps, ReactNode } from "react"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerDescription, DrawerFooter, DrawerHeader, DrawerPanel, DrawerPopup, DrawerTitle } from "@/components/ui/drawer"

type PopupProps = ComponentProps<typeof DialogPopup>

export function ResponsiveOverlay({ phone, open, onOpenChange, onOpenChangeComplete, title, description,
  initialFocus, finalFocus, pairing, children, footer }: {
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenChangeComplete: (open: boolean) => void
  title: ReactNode
  description: string
  initialFocus?: PopupProps["initialFocus"]
  finalFocus: PopupProps["finalFocus"]
  pairing?: boolean
  children: ReactNode
  footer: ReactNode
}) {
  const rootProps = { open, onOpenChange, onOpenChangeComplete }
  const popupProps = { initialFocus, finalFocus }
  if (phone) {
    return (
      <Drawer {...rootProps}>
        <DrawerPopup {...popupProps} showBar showCloseButton className={pairing ? "h-[600px]" : undefined}>
          <DrawerHeader className={pairing ? "gap-7 px-5 pt-10 pe-14" : "pe-14"}>
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          <DrawerPanel className={pairing ? "px-5" : undefined}>{children}</DrawerPanel>
          <DrawerFooter variant={pairing ? "bare" : "default"} className={pairing
            ? "flex-col gap-3 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(9))] sm:flex-col"
            : "flex-col sm:flex-col"}>
            {footer}
          </DrawerFooter>
        </DrawerPopup>
      </Drawer>
    )
  }

  return (
    <Dialog {...rootProps}>
      <DialogPopup {...popupProps} data-displays-overlay bottomStickOnMobile={false} className={pairing ? "max-w-[600px]" : "max-w-[520px]"}>
        <DialogHeader className="pe-14">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogPanel>{children}</DialogPanel>
        <DialogFooter>{footer}</DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}
