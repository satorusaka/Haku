import type { ComponentProps, ReactNode } from "react"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerDescription, DrawerFooter, DrawerHeader, DrawerPanel, DrawerPopup, DrawerTitle } from "@/components/ui/drawer"
import { cn } from "@/lib/utils"

type PopupProps = ComponentProps<typeof DialogPopup>

export function ResponsiveOverlay({ phone, open, onOpenChange, onOpenChangeComplete, icon, title, description,
  initialFocus, finalFocus, pairing, showCloseButton = true, children, footer }: {
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenChangeComplete: (open: boolean) => void
  /** Beside the title and description. */
  icon?: ReactNode
  title: ReactNode
  /** Only for what the title and fields don't already say. */
  description?: string
  initialFocus?: PopupProps["initialFocus"]
  finalFocus: PopupProps["finalFocus"]
  pairing?: boolean
  showCloseButton?: boolean
  children: ReactNode
  footer: ReactNode
}) {
  const rootProps = { open, onOpenChange, onOpenChangeComplete }
  const popupProps = { initialFocus, finalFocus }
  const titleClass = cn("wrap-anywhere", pairing && "leading-tight", icon ? "leading-6 text-balance" : undefined)
  if (phone) {
    const header = (
      <DrawerHeader className={pairing ? "gap-7 px-5 pt-10 pe-14" : "pe-14"}>
        <HeaderText icon={icon}>
          <DrawerTitle className={titleClass}>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </HeaderText>
      </DrawerHeader>
    )
    return (
      <Drawer {...rootProps}>
        <DrawerPopup {...popupProps} showBar showCloseButton={showCloseButton} className={pairing ? "h-[600px]" : undefined}>
          {pairing ? (
            <DrawerPanel className="p-0!">
              {header}
              <div className="px-5 py-1">{children}</div>
            </DrawerPanel>
          ) : (
            <>
              {header}
              <DrawerPanel>{children}</DrawerPanel>
            </>
          )}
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
      <DialogPopup {...popupProps} data-displays-overlay bottomStickOnMobile={false} showCloseButton={showCloseButton} className={pairing ? "max-w-[600px]" : "max-w-[520px]"}>
        <DialogHeader className="pe-14">
          <HeaderText icon={icon}>
            <DialogTitle className={titleClass}>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </HeaderText>
        </DialogHeader>
        <DialogPanel>{children}</DialogPanel>
        <DialogFooter>{footer}</DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}

function HeaderText({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return icon ? <div className="flex items-start gap-3.5">{icon}<div className="flex min-w-0 flex-col gap-1.5 self-center">{children}</div></div> : children
}
