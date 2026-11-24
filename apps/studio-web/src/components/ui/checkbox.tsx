"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import { MinusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons"

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "group/checkbox peer relative flex size-4 shrink-0 items-center justify-center rounded-sm border border-border-control transition-colors outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-border-control after:absolute after:-inset-x-3 after:-inset-y-2 data-disabled:cursor-not-allowed data-disabled:border-border-subtle data-disabled:data-checked:border-transparent data-disabled:data-checked:bg-accent-subtle data-disabled:data-checked:text-text-disabled aria-invalid:border-status-danger aria-invalid:aria-checked:border-accent-solid data-checked:border-accent-solid data-checked:bg-accent-solid data-checked:text-text-on-accent data-indeterminate:border-accent-solid data-indeterminate:bg-accent-solid data-indeterminate:text-text-on-accent data-disabled:data-indeterminate:border-transparent data-disabled:data-indeterminate:bg-accent-subtle data-disabled:data-indeterminate:text-text-disabled group-has-[:focus-visible]/field-label:data-checked:border-accent-solid focus-ring",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        {/* Haku DS · Checkbox Mixed: a dash on the accent fill instead of the tick. */}
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.5} className="group-data-indeterminate/checkbox:hidden" />
        <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} className="hidden group-data-indeterminate/checkbox:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
