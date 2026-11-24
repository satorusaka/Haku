import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-control border border-border-control bg-control-field px-2.5 py-2 text-studio-small transition-colors placeholder:text-text-secondary disabled:cursor-not-allowed disabled:bg-surface-raised disabled:text-text-disabled aria-invalid:border-status-danger",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
