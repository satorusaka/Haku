import { cn } from "@/lib/utils"

/** Studio's dotted canvas, for the area around a preview or behind a form. */
export const dotted = "bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px]"

/** The gap between two sections of a page: one row of dots, halfway between its lines. */
export function DottedGap({ className }: { className?: string }) {
  return <div aria-hidden className={cn("h-6 shrink-0 border-y border-haku-divider-subtle", dotted, "bg-position-[0_50%]", className)} />
}
