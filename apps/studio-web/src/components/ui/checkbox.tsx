import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { cn } from "cn"
import { HugeiconsIcon } from "@hugeicons/react"
import { MinusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons"

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-badge border border-border-control bg-control-field transition-colors hover:border-border-control-hover disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-status-danger data-checked:border-accent-solid data-checked:bg-accent-solid data-checked:text-text-on-accent data-indeterminate:border-accent-solid data-indeterminate:bg-accent-solid data-indeterminate:text-text-on-accent",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <HugeiconsIcon icon={props.indeterminate ? MinusSignIcon : Tick02Icon} strokeWidth={2} aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
