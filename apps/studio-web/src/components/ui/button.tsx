import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Loading03Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-control border border-transparent bg-clip-padding text-studio-small whitespace-nowrap select-none transition-colors duration-(--haku-motion-feedback) ease-(--haku-motion-ease-out) disabled:cursor-not-allowed disabled:bg-surface-raised disabled:text-text-disabled [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-accent-solid text-text-on-accent hover:bg-accent-hover active:bg-accent-pressed",
        outline: "border-border-control bg-surface-canvas text-text-primary hover:bg-state-hover active:bg-state-pressed",
        secondary: "border-border-default bg-surface-raised text-text-primary hover:border-border-strong hover:bg-surface-overlay active:bg-state-pressed",
        ghost: "text-text-secondary hover:bg-state-hover hover:text-text-primary active:bg-state-pressed aria-expanded:bg-state-selected",
        destructive: "bg-status-danger-subtle text-status-danger hover:border-status-danger active:bg-state-pressed",
        link: "text-accent-text underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2.5",
        lg: "h-10 px-4",
        icon: "size-8",
        "icon-sm": "size-7",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  children,
  disabled,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      {...props}
      className={cn(buttonVariants({ variant, size, className }), loading && 'relative')}
      aria-busy={loading || props['aria-busy']}
      disabled={loading || disabled}
    >
      {loading ? (
        <>
          <span className="inline-flex items-center gap-2 opacity-0">{children}</span>
          <HugeiconsIcon icon={Loading03Icon} className="absolute size-4 animate-spin text-text-secondary" aria-hidden="true" />
        </>
      ) : children}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
