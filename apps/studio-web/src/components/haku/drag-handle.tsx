import type { HTMLAttributes, KeyboardEvent, Ref } from "react"
import { DragDropVerticalIcon } from "@hugeicons/core-free-icons"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { StudioIcon } from "./icon"

/**
 * The grip on a sortable row (dnd-kit has no coss counterpart). With a label it is a coss ghost icon button that keyboard
 * users focus and move with the arrow keys; without one it is a pointer-only grip hidden from assistive tech.
 */
export function DragHandle({ label, position, activatorRef, listeners, describedBy, onKeyDown, className }: {
  /** "Reorder Heat": leave it out for a pointer-only grip. */
  label?: string
  /** "2 of 5", read after the label. */
  position?: string
  activatorRef: Ref<HTMLElement>
  listeners: HTMLAttributes<HTMLElement> | undefined
  describedBy?: string
  onKeyDown?: (event: KeyboardEvent) => void
  className?: string
}) {
  const grip = "cursor-grab touch-none text-haku-secondary active:cursor-grabbing"
  if (!label) return <span ref={activatorRef} data-drag-handle aria-hidden {...listeners}
    className={cn("flex size-8 items-center justify-center rounded-md sm:size-7", grip, className)}>
    <StudioIcon icon={DragDropVerticalIcon} className="size-4" />
  </span>
  return <Button ref={activatorRef as Ref<HTMLButtonElement>} variant="ghost" size="icon-sm" data-drag-handle aria-label={label}
    aria-roledescription="sortable" aria-describedby={describedBy} aria-description={position ? `Position ${position}` : undefined}
    onKeyDown={onKeyDown} {...listeners} className={cn(grip, "hover:bg-transparent", className)}>
    <StudioIcon icon={DragDropVerticalIcon} className="size-4" aria-hidden />
  </Button>
}
