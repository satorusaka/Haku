import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

// Haku DS · Shared / Badge: a 2 px tone bar plus mono uppercase text. Never colour alone; text ≤ 12 characters.
// The display's status tag uses the same design.
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center gap-1.5 overflow-hidden rounded-sm border border-border-default bg-transparent pr-1.5 pl-1 font-mono text-studio-label leading-none whitespace-nowrap text-text-secondary uppercase before:h-2.5 before:w-0.5 before:shrink-0 before:rounded-full before:content-[''] focus-ring",
  {
    variants: {
      tone: {
        neutral: "before:bg-text-tertiary",
        accent: "before:bg-accent-solid",
        success: "before:bg-status-success",
        warning: "before:bg-status-warning",
        danger: "before:bg-status-danger",
        info: "before:bg-status-info",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

function Badge({
  className,
  tone = "neutral",
  allowLong = false,
  render,
  ...props
}: useRender.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    /** Skip the 12-character check. Only for Studio chrome that isn't a widget tag ("Server online"). */
    allowLong?: boolean
  }) {
  if (import.meta.env.DEV && !allowLong && typeof props.children === "string" && props.children.length > 12) {
    console.warn(`Badge text "${props.children}" is longer than 12 characters; shorten it to fit a 2×2 header.`)
  }
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ tone }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      tone,
    },
  })
}

export { Badge, badgeVariants }
