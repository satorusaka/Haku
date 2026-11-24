import { HugeiconsIcon } from "@hugeicons/react"
import { Loading03Icon } from "@hugeicons/core-free-icons"

import { cn } from "@/lib/utils"

type SpinnerProps = {
  className?: string
  /** Announced as a status. Omit inside a control that already reports aria-busy. */
  label?: string
}

function Spinner({ className, label }: SpinnerProps) {
  return (
    <HugeiconsIcon
      icon={Loading03Icon}
      strokeWidth={1.5}
      data-slot="spinner"
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("size-4 animate-spin motion-reduce:animate-none", className)}
    />
  )
}

export { Spinner }
