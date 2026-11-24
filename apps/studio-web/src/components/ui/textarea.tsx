import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full px-2.5 py-2 text-base md:text-studio-body rounded-md border border-border-control bg-control-field text-text-primary transition-colors duration-(--haku-motion-feedback) ease-haku outline-none hover:border-border-control-hover placeholder:text-text-tertiary focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-transparent disabled:text-text-disabled aria-invalid:border-status-danger aria-invalid:hover:border-status-danger",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
