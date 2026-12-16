import { useState, type KeyboardEvent, type ReactNode } from "react"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { DashboardSquare01Icon as SquaresFourIcon, DragDropVerticalIcon as DotsSixVerticalIcon, Home01Icon as HouseIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import type { StudioGlyph } from "@/components/haku/icon"
import { cn } from "@/lib/utils"
import type { EditorPage } from "./model"

/**
 * The display's pages as rows of one card, in page order. Dragging a row's handle reorders the pages, and the up and down
 * arrow keys move the focused handle's page one place. Clicking a row shows the page on the canvas.
 *
 * dnd-kit's keyboard sensor isn't used: inside the scrolling inspector it scrolls the panel instead of moving the card
 * whenever the card sits in the panel's lower half.
 */
export function PageCards({ pages, homePageId, onReveal, onReorder }: {
  pages: EditorPage[]
  homePageId: string | null
  onReveal: (id: string) => void
  /** Missing when the draft is read-only: the cards stay in place. */
  onReorder?: (order: string[]) => void
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [announcement, setAnnouncement] = useState("")
  const ids = pages.map(page => page.id)
  const name = (id: string | number) => pages.find(page => page.id === id)?.name ?? "page"
  function move(from: number, to: number) {
    if (!onReorder || to < 0 || to >= ids.length || from === to) return
    onReorder(arrayMove(ids, from, to))
    setAnnouncement(`${name(ids[from]!)} moved to position ${to + 1} of ${ids.length}.`)
  }
  function end({ active, over }: DragEndEvent) {
    if (over) move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
  }
  return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
    accessibility={{
      screenReaderInstructions: { draggable: "Press the up or down arrow key to move the page, or drag it." },
      // Pointer drags announce where the page lands through the status below.
      announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
    }}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <ol aria-label="Pages" className={inspectorList}>
        {pages.map((page, index) => <PageCard key={page.id} page={page} index={index} home={page.id === homePageId}
          sortable={Boolean(onReorder)} onReveal={() => onReveal(page.id)}
          onMoveKey={event => {
            const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
            if (!offset) return
            event.preventDefault()
            move(index, index + offset)
          }} />)}
      </ol>
    </SortableContext>
    <p role="status" className="sr-only">{announcement}</p>
  </DndContext>
}

function PageCard({ page, index, home, sortable, onReveal, onMoveKey }: {
  page: EditorPage; index: number; home: boolean; sortable: boolean; onReveal: () => void; onMoveKey: (event: KeyboardEvent) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: page.id, disabled: !sortable })
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("relative", isDragging && "z-10")}>
    <InspectorCard icon={home ? HouseIcon : SquaresFourIcon} label={page.name} lifted={isDragging} onClick={onReveal}
      accessibleName={`${page.name}${home ? ", Home" : ""}, page ${index + 1}`}
      trailing={<span className="font-mono text-xs text-haku-secondary">{String(index + 1).padStart(2, "0")}</span>}
      leading={sortable && <Button ref={setActivatorNodeRef} variant="ghost" size="icon-sm" aria-label={`Move ${page.name}`}
        className="cursor-grab touch-none text-haku-secondary active:cursor-grabbing" {...attributes} {...listeners} onKeyDown={onMoveKey}>
        <StudioIcon icon={DotsSixVerticalIcon} />
      </Button>} />
  </li>
}

/** One card holding an inspector list's rows, divided like the Shown and Hidden cards of list settings. */
export const inspectorList = "grid grid-cols-1 rounded-lg border border-haku-divider bg-haku-raised [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle"

/**
 * A row in an inspector list: an optional leading control (a drag handle), then a button with an icon, a label and a
 * trailing detail, such as a page number or "Unplaced". While dragged it lifts out of its card.
 */
export function InspectorCard({ icon, label, trailing, leading, lifted, accessibleName, disabled, onClick }: {
  icon: StudioGlyph; label: string; trailing?: ReactNode; leading?: ReactNode; lifted?: boolean; disabled?: boolean
  /** Replaces the button's name when its text alone doesn't say enough, such as which page is Home. */
  accessibleName?: string
  onClick: () => void
}) {
  return <div className={cn("flex min-h-10 items-center gap-0.5 p-1", lifted && "rounded-lg border border-haku-divider bg-haku-raised shadow-lg")}>
    {leading}
    <Button variant="ghost" size="sm" className="min-w-0 flex-1 justify-start gap-2.5 px-2 font-normal" aria-label={accessibleName} disabled={disabled} onClick={onClick}>
      <StudioIcon icon={icon} className="text-haku-secondary" />
      <span className="truncate" title={label}>{label}</span>
      {trailing && <span className="ms-auto shrink-0">{trailing}</span>}
    </Button>
  </div>
}
