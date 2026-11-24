import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { cn } from "@/lib/utils"

type IconProps = {
  icon: IconSvgElement
  /** Haku DS uses 16 and 20 px icons. */
  size?: 16 | 20
  className?: string
  /** Decorative by default. Pass a label only when the icon carries meaning on its own. */
  label?: string
}

/** Hugeicons Stroke Rounded at Haku's sizes, inheriting the text colour. */
export function Icon({ icon, size = 16, className, label }: IconProps) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={1.5}
      color="currentColor"
      className={cn("shrink-0", className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  )
}
