import { useState, type KeyboardEvent } from "react"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { DashboardSquare01Icon, DragDropVerticalIcon, Home01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { StatusBadge } from "@/shell/status-badge"
import { cn } from "@/lib/utils"
import type { EditorPage } from "./model"

/**
 * The display's pages as cards in page order. Dragging a card's handle reorders the pages, and the up and down arrow
 * keys move the focused handle's page one place. Clicking a card shows the page on the canvas.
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
      <ol aria-label="Pages" className="grid gap-1.5">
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
    <Card className={cn("flex-row items-center gap-0.5 rounded-xl p-1", isDragging && "shadow-lg/10")}>
    {sortable && <Button ref={setActivatorNodeRef} variant="ghost" size="icon-sm" aria-label={`Move ${page.name}`}
      className="cursor-grab touch-none text-haku-secondary active:cursor-grabbing" {...attributes} {...listeners} onKeyDown={onMoveKey}>
      <StudioIcon icon={DragDropVerticalIcon} />
    </Button>}
    <Button variant="ghost" size="sm" className="min-w-0 flex-1 justify-start gap-2.5 px-2 font-normal" onClick={onReveal}>
      <StudioIcon icon={home ? Home01Icon : DashboardSquare01Icon} className="text-haku-secondary" />
      <span className="font-mono text-xs text-haku-secondary">{String(index + 1).padStart(2, "0")}</span>
      <span className="truncate">{page.name}</span>
      {home && <span className="ms-auto"><StatusBadge>Home</StatusBadge></span>}
    </Button>
    </Card>
  </li>
}
