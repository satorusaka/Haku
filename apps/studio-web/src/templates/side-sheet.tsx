import type { ReactNode } from "react"

import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useIsTablet } from "@/hooks/use-media-query"

type SideSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

/** Sheet for side editing (right drawer); a bottom sheet on phones. */
export function SideSheet({ open, onOpenChange, title, description, children, footer }: SideSheetProps) {
  const isTablet = useIsTablet()
  return (
    <Sheet open={open} onOpenChange={next => onOpenChange(next)}>
      <SheetContent
        side={isTablet ? "right" : "bottom"}
        className={isTablet ? "w-[420px] max-w-[calc(100vw-2rem)] gap-0 p-0 sm:max-w-[420px]" : "max-h-[90dvh] gap-0 rounded-t-xl p-0"}
      >
        <SheetHeader className="border-b border-border-default px-5 py-4">
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <SheetFooter className="flex-row justify-end gap-2 border-t border-border-default px-5 py-4">{footer}</SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
