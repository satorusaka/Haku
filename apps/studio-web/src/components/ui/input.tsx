import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 px-2.5 py-1 text-base md:text-studio-body rounded-md border border-border-control bg-control-field text-text-primary transition-colors duration-(--haku-motion-feedback) ease-haku outline-none hover:border-border-control-hover placeholder:text-text-tertiary focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-transparent disabled:text-text-disabled aria-invalid:border-status-danger aria-invalid:hover:border-status-danger file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-studio-body file:font-medium file:text-text-primary",
        className
      )}
      {...props}
    />
  )
}

export { Input }
