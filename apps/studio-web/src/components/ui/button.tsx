import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { Loading03Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { cn } from "@/lib/utils"

// Haku DS · Studio / Button. Type → variant, Size → size. Behaviour is Base UI's; only styling changes.
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent text-studio-body-strong whitespace-nowrap select-none transition-colors duration-(--haku-motion-feedback) ease-haku focus-ring disabled:pointer-events-none disabled:text-text-disabled data-[loading]:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-accent-solid text-text-on-accent hover:bg-accent-hover active:bg-accent-pressed disabled:bg-accent-subtle",
        secondary:
          "border-border-strong bg-surface-panel text-text-primary hover:bg-state-hover active:bg-state-pressed aria-expanded:bg-state-pressed disabled:border-border-subtle disabled:bg-transparent",
        ghost:
          "text-text-primary hover:bg-state-hover active:bg-state-pressed aria-expanded:bg-state-pressed",
        // Hover and pressed layer the state tint over the red fill instead of replacing it.
        danger:
          "bg-status-danger-subtle text-status-danger hover:shadow-[inset_0_0_0_100vmax_var(--haku-state-hover)] active:shadow-[inset_0_0_0_100vmax_var(--haku-state-pressed)] focus-visible:hover:shadow-focus disabled:text-status-danger/45",
      },
      size: {
        s: "h-7 px-2.5",
        m: "h-8 px-3",
        "icon-s": "size-7",
        "icon-m": "size-8",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "m",
    },
  }
)

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** Shows a spinner, keeps the label's width and blocks presses. */
    loading?: boolean
  }

function Button({ className, variant, size, loading = false, children, disabled, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      // Loading blocks pointer and keyboard presses but keeps focus where it was.
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {loading ? (
        <>
          <span className="invisible inline-flex items-center gap-1.5">{children}</span>
          <span className="absolute inset-0 inline-flex items-center justify-center">
            <Icon icon={Loading03Icon} size={16} className="animate-spin motion-reduce:animate-none" />
          </span>
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
export type { ButtonProps }
