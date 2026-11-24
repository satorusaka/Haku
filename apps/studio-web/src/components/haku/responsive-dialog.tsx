import type { ReactNode } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Cancel01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { useIsTablet } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

type ResponsiveDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Actions. Desktop: right-aligned row. Phone: full-width stack, primary first. */
  footer?: ReactNode
  /** Dialog width from 768 px. */
  className?: string
}

/**
 * Haku DS · Studio / Dialog that becomes a Bottom sheet below 768 px (N4–N6).
 * The same content tree renders in both, so state survives a resize.
 */
export function ResponsiveDialog({ open, onOpenChange, title, description, children, footer, className }: ResponsiveDialogProps) {
  const isTablet = useIsTablet()

  if (isTablet) {
    return (
      <Dialog open={open} onOpenChange={next => onOpenChange(next)}>
        <DialogContent className={className}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
          {footer ? <DialogFooter>{footer}</DialogFooter> : null}
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Drawer open={open} onOpenChange={next => onOpenChange(next)}>
      <DrawerContent>
        <DrawerHeader className="flex-row items-start justify-between gap-4 text-left group-data-[swipe-axis=y]/drawer-popup:text-left">
          <div className="grid min-w-0 gap-1.5">
            <DrawerTitle>{title}</DrawerTitle>
            {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          </div>
          <DrawerClose render={<Button variant="ghost" size="icon-m" aria-label="Close" className="-mt-1 -mr-2 shrink-0" />}>
            <Icon icon={Cancel01Icon} size={20} />
          </DrawerClose>
        </DrawerHeader>
        <div className={cn("grid gap-4 overflow-y-auto px-4 py-4")}>{children}</div>
        {footer ? <DrawerFooter className="flex-col-reverse *:w-full">{footer}</DrawerFooter> : null}
      </DrawerContent>
    </Drawer>
  )
}
