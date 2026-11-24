import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-control border border-border-control bg-control-field px-2.5 text-studio-small transition-colors duration-(--haku-motion-feedback) placeholder:text-text-secondary hover:border-border-control-hover disabled:cursor-not-allowed disabled:bg-surface-raised disabled:text-text-disabled aria-invalid:border-status-danger",
        className
      )}
      {...props}
    />
  )
}

export { Input }
