import type { CSSProperties, ReactNode } from "react"
import { cn } from "@/lib/utils"
import "./display-bezel.css"

/** A screen in a device frame. The frame is drawn outside this box, `size` px wide, so leave room for it around. */
export function DisplayBezel({ size, selected, className, style, children }: {
  size: number
  selected?: boolean
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return <div className={cn("relative", className)} style={{ ...style, "--bezel": `${size}px` } as CSSProperties}>
    <div aria-hidden className="display-bezel" data-selected={selected} />
    <div className="display-bezel-screen">{children}</div>
  </div>
}
