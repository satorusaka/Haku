// An ordered list setting (ADR-035, amended 6 December 2026), drawn as two cards. Shown holds the chosen items in order:
// drag a row by its handle, or press the up and down arrow keys on the focused handle, and Hide moves it to Hidden.
// Hidden holds the rest in the choices' order, and Show (or a drag) brings one back. A null value follows the device,
// so Shown mirrors what it offers until the Owner changes something.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import {
  closestCenter, DndContext, DragOverlay, PointerSensor, pointerWithin, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent, type UniqueIdentifier,
} from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { AddCircleIcon, AlertCircleIcon, Delete02Icon, DragDropVerticalIcon, MinusSignCircleIcon, UnavailableIcon, Undo02Icon } from "@hugeicons/core-free-icons"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { fieldLabel, isIconName, optionLabel, reportedAt, reportedOptionNames, type SettingContext } from "./setting-field"
import { SettingSection } from "./setting-section"

type ListDeclaration = Extract<V2SettingDeclaration, { kind: "list" }>
type Row = { value: string; label: string; icon?: string; shown: boolean; offered: boolean; known: boolean }
type Card = "shown" | "hidden"

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
const cards = new Set<UniqueIdentifier>(["card:shown", "card:hidden"])

export function ListSetting({ name, declaration, value, onChange, context }: {
  name?: string
  declaration: ListDeclaration
  value: V2SettingValue
  onChange: (value: V2SettingValue) => void
  context: SettingContext
}) {
  const labelId = `editor-setting-${name ?? declaration.label}`
  const { choices } = declaration.of
  const fromInput = !Array.isArray(choices)
  const live = (input: string, field: string) => {
    const report = context.boundValues?.[input]
    return report === undefined ? null : strings(reportedAt(report, field))
  }
  const reported = fromInput ? live(choices.from.input, choices.from.field) : null
  const labels = fromInput ? reportedOptionNames(context.boundValues?.[choices.from.input], choices.from.field, "labels") : null
  const available: { value: string; label: string; icon?: string }[] = fromInput
    ? (reported ?? []).map(item => ({ value: item, label: optionLabel(labels, item) }))
    : choices
  // Fixed choices the unit doesn't report can't be shown. Without a bound unit nothing is known, so nothing is held back.
  const offeredList = declaration.offeredBy ? live(declaration.offeredBy.input, declaration.offeredBy.field) : null
  const offered = (item: string) => offeredList === null || offeredList.includes(item)

  // Until the resource reports its options nothing is known, so saved items show neutrally instead of "No longer offered".
  // An unbound input needs a resource; a bound one is waiting for the device.
  const unbound = fromInput && reported === null
  const bound = fromInput && (context.boundInputs ?? Object.keys(context.boundValues ?? {})).includes(choices.from.input)
  const following = value === null
  const explicit = Array.isArray(value) ? strings(value) : []
  const shown = following ? available.filter(choice => offered(choice.value)).slice(0, declaration.max).map(choice => choice.value) : explicit
  const known = new Map(available.map(choice => [choice.value, choice]))
  const labelOf = (item: string) => known.get(item)?.label ?? optionLabel(labels, item)
  const shownRows: Row[] = shown.map(item => ({ value: item, label: labelOf(item), icon: known.get(item)?.icon, shown: true,
    offered: unbound || (known.has(item) && offered(item)), known: unbound || known.has(item) }))
  // Hidden keeps the choices' order, with the ones the unit doesn't offer settled at the bottom: they can't move, so
  // they never sit between rows that can.
  const settled = (item: string) => offered(item) ? 0 : 1
  const rank = (item: string) => settled(item) * available.length + available.findIndex(choice => choice.value === item)
  const hiddenRows: Row[] = available.filter(choice => !shown.includes(choice.value))
    .sort((x, y) => rank(x.value) - rank(y.value))
    .map(choice => ({ ...choice, shown: false, offered: offered(choice.value), known: true }))
  const min = declaration.min ?? 0
  const atMax = shown.length >= declaration.max
  const atMin = min > 0 && shown.length <= min

  // A list that follows the device by default goes back to following it when emptied, rather than saving a list of nothing.
  const follows = declaration.default === null
  const commit = (next: string[]) => onChange(next.length === 0 && follows ? null : next)

  // Moving a row remounts it in its new place, so focus is put back on it once the list has redrawn.
  const root = useRef<HTMLDivElement>(null)
  const refocus = useRef<{ value: string; part: "action" | "handle" } | null>(null)
  useEffect(() => {
    const want = refocus.current
    refocus.current = null
    if (!want || !root.current) return
    const row = [...root.current.querySelectorAll<HTMLElement>("[data-row]")].find(element => element.dataset.row === want.value)
    const action = row?.querySelector<HTMLElement>("[data-row-action]")
    const handle = row?.querySelector<HTMLElement>("[data-drag-handle]")
    const target = want.part === "action" && action && action.getAttribute("aria-disabled") !== "true" ? action : handle ?? action
    target?.focus()
  })

  const [announcement, setAnnouncement] = useState("")
  const move = (from: number, to: number, focus = false) => {
    if (to < 0 || to >= shown.length || from === to) return
    onChange(arrayMove(shown, from, to))
    if (focus) refocus.current = { value: shown[from]!, part: "handle" }
    setAnnouncement(`${labelOf(shown[from]!)} moved to position ${to + 1} of ${shown.length}.`)
  }
  const hide = (item: string, focus = false) => {
    if (atMin && known.has(item) && offered(item)) return
    commit(shown.filter(other => other !== item))
    if (focus) refocus.current = { value: item, part: "action" }
    setAnnouncement(`${labelOf(item)} hidden.`)
  }
  const show = (item: string, at = shown.length, focus = false) => {
    if (atMax || shown.includes(item)) return
    commit([...shown.slice(0, at), item, ...shown.slice(at)])
    if (focus) refocus.current = { value: item, part: "action" }
    setAnnouncement(`${labelOf(item)} shown.`)
  }
  const remove = (item: string) => {
    commit(shown.filter(other => other !== item))
    setAnnouncement(`${labelOf(item)} removed.`)
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  // While a row is dragged, both cards draw from a draft: crossing into the other card moves the row there at once, so
  // that card makes room and the drop lands where the gap is. The lifted row is drawn above everything by DragOverlay.
  type Draft = { shown: string[]; hidden: string[] }
  const [draft, setDraft] = useState<Draft | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const hiddenOrder = (items: string[]) => [...items].sort((x, y) => rank(x) - rank(y))
  const current: Draft = draft ?? { shown, hidden: hiddenRows.map(row => row.value) }
  const cardIn = (lists: Draft, id: UniqueIdentifier | undefined): Card | null => {
    if (id === undefined) return null
    if (id === "card:shown" || lists.shown.includes(String(id))) return "shown"
    if (id === "card:hidden" || lists.hidden.includes(String(id))) return "hidden"
    return null
  }
  const rowFor = new Map([...shownRows, ...hiddenRows].map(row => [row.value, row]))
  // Leaving Shown is refused at min, and entering it at max.
  const canEnter = (lists: Draft, item: string, to: Card) => to === "shown"
    ? lists.shown.length < declaration.max
    : !(min > 0 && lists.shown.length <= min && known.has(item) && offered(item))
  const [refusedOver, setRefusedOver] = useState<Card | null>(null)
  // Rows under the pointer win; between rows (or over an empty card) the card itself is the target. When the pointer is
  // over neither, as when a card shifts after a row crosses into the other, the last target holds, so the row doesn't
  // bounce back. Just after a crossing the target holds for a frame while the cards reflow.
  const lastOver = useRef<UniqueIdentifier | null>(null)
  const settling = useRef(false)
  const collision: CollisionDetection = args => {
    if (settling.current && lastOver.current !== null) return [{ id: lastOver.current }]
    const hits = pointerWithin(args)
    const rows = hits.filter(hit => !cards.has(hit.id))
    const found = rows.length ? rows : hits
    if (found.length) { lastOver.current = found[0]!.id; return found }
    return lastOver.current !== null ? [{ id: lastOver.current }] : closestCenter(args)
  }
  const settle = () => { settling.current = true; requestAnimationFrame(() => requestAnimationFrame(() => { settling.current = false })) }
  const start = ({ active }: DragStartEvent) => {
    lastOver.current = null
    setActive(String(active.id))
    setDraft({ shown, hidden: hiddenRows.map(row => row.value) })
  }
  const over = ({ active, over }: DragOverEvent) => {
    if (!draft) return
    const item = String(active.id)
    const from = cardIn(draft, item)
    const to = cardIn(draft, over?.id)
    if (!from || !to || from === to) { setRefusedOver(null); return }
    // A row the unit doesn't know can only be removed, not hidden.
    if (!canEnter(draft, item, to) || (to === "hidden" && !known.has(item))) { setRefusedOver(to); return }
    setRefusedOver(null)
    if (to === "shown") {
      const at = over!.id === "card:shown" ? draft.shown.length : draft.shown.indexOf(String(over!.id))
      setDraft({ shown: [...draft.shown.slice(0, at), item, ...draft.shown.slice(at)], hidden: draft.hidden.filter(other => other !== item) })
    } else {
      setDraft({ shown: draft.shown.filter(other => other !== item), hidden: hiddenOrder([...draft.hidden, item]) })
    }
    settle()
  }
  const end = ({ active, over }: DragEndEvent) => {
    const lists = draft
    setDraft(null); setActive(null); setRefusedOver(null)
    if (!lists || !over) return
    const item = String(active.id)
    let next = lists.shown
    if (cardIn(lists, item) === "shown" && cardIn(lists, over.id) === "shown" && over.id !== "card:shown") {
      next = arrayMove(lists.shown, lists.shown.indexOf(item), lists.shown.indexOf(String(over.id)))
    }
    if (next.length === shown.length && next.every((value, index) => value === shown[index])) return
    const was = shown.includes(item)
    const is = next.includes(item)
    commit(next)
    setAnnouncement(was && !is ? `${labelOf(item)} hidden.` : !was && is ? `${labelOf(item)} shown.`
      : `${labelOf(item)} moved to position ${next.indexOf(item) + 1} of ${next.length}.`)
  }
  const cancel = () => { setDraft(null); setActive(null); setRefusedOver(null) }

  const onHandleKey = (item: string) => (event: KeyboardEvent) => {
    const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
    if (!offset) return
    event.preventDefault()
    const index = shown.indexOf(item)
    move(index, index + offset, true)
  }
  const noun = declaration.label.toLowerCase()
  // A widget can name the cards, such as Favourites and Other services (HAK-388).
  const names = declaration.names ?? { shown: "Shown", hidden: "Hidden" }
  const shownCount = current.shown.length
  const draftAtMax = shownCount >= declaration.max
  const draftAtMin = min > 0 && shownCount <= min

  const renderRow = (value: string, card: Card, index: number) => {
    const base = rowFor.get(value)!
    const row = { ...base, shown: card === "shown" }
    if (card === "shown") return <ListRow key={value} row={row} draggable
      onHandleKey={onHandleKey(value)} position={`${index + 1} of ${current.shown.length}`}
      action={!row.known
        ? <RowAction icon={Delete02Icon} label={`Remove ${row.label}`} onClick={() => remove(value)} reason={null} />
        : <RowAction icon={MinusSignCircleIcon} label={`Hide ${row.label}`} onClick={() => hide(value, true)}
          reason={draftAtMin && row.offered ? `Keep at least ${min}` : null} />}
      note={!row.known ? <NoteIcon note="No longer offered" icon={AlertCircleIcon} />
        : !row.offered ? <NoteIcon note="Not offered by this unit" icon={UnavailableIcon} /> : null} />
    return <ListRow key={value} row={row} draggable={row.offered}
      action={row.offered ? <RowAction icon={AddCircleIcon} label={`Show ${row.label}`} onClick={() => show(value, undefined, true)}
        reason={draftAtMax ? `Up to ${declaration.max} ${noun}. Hide one first.` : null} /> : null}
      note={row.offered ? null : <NoteIcon note="Not offered by this unit" icon={UnavailableIcon} />} />
  }
  const lifted = active ? rowFor.get(active) : null

  return <SettingSection id={`list:${name ?? declaration.label}`} labelId={labelId} label={declaration.label}
    summary={`${shownCount} of ${declaration.max}`} defaultOpen>
    <div ref={root} className="grid grid-cols-1 gap-1.5">
      {following && <p className="text-xs text-haku-secondary">Following the device</p>}
      {follows && !following && <Button variant="ghost" size="xs" className="justify-self-start text-haku-secondary" onClick={() => onChange(null)}>
        <StudioIcon icon={Undo02Icon} aria-hidden />Follow the device</Button>}
      {unbound && <p className="text-xs text-haku-secondary">{bound ? "Waiting for the device's options" : "Choose a resource first"}</p>}
      {(shownRows.length > 0 || hiddenRows.length > 0) && <DndContext sensors={sensors} collisionDetection={collision}
        modifiers={[restrictToVerticalAxis]} onDragStart={start} onDragOver={over} onDragEnd={end} onDragCancel={cancel}
        accessibility={{
          screenReaderInstructions: { draggable: "Press the up or down arrow key to move the item, or drag it. Hide and Show move it between Shown and Hidden." },
          // Every move is announced through the status below.
          announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
        }}>
        <ListCard card="shown" label={names.shown} refused={refusedOver === "shown"} empty={declaration.names ? "None yet" : "Nothing shown"}>
          <SortableContext items={current.shown} strategy={verticalListSortingStrategy}>
            {current.shown.map((value, index) => renderRow(value, "shown", index))}
          </SortableContext>
        </ListCard>
        <div className="flex items-baseline justify-between gap-2 pt-1.5">
          <span className={fieldLabel}>{names.hidden}</span>
          <span className="font-mono text-xs text-haku-secondary">{current.hidden.length}</span>
        </div>
        <ListCard card="hidden" label={names.hidden} refused={refusedOver === "hidden"} empty={declaration.names ? "Drag here to remove" : "Drag here to hide"}>
          <SortableContext items={current.hidden.filter(value => rowFor.get(value)?.offered)} strategy={verticalListSortingStrategy}>
            {current.hidden.map((value, index) => renderRow(value, "hidden", index))}
          </SortableContext>
        </ListCard>
        {createPortal(<DragOverlay modifiers={[restrictToVerticalAxis]} dropAnimation={{ duration: 160, easing: "ease-out" }}>
          {lifted && <RowView row={{ ...lifted, shown: current.shown.includes(lifted.value) }} lifted />}
        </DragOverlay>, document.body)}
      </DndContext>}
      <p role="status" className="sr-only">{announcement}</p>
    </div>
  </SettingSection>
}

function ListCard({ card, label, refused, empty, children }: {
  card: Card; label: string; refused: boolean; empty: string; children: ReactNode
}) {
  const { setNodeRef } = useDroppable({ id: `card:${card}` })
  return <ul ref={setNodeRef} aria-label={label} data-card={card} data-refused={refused || undefined}
    className={cn("grid grid-cols-1 rounded-lg border border-haku-divider bg-haku-raised transition-[opacity,border-color] duration-150",
      "[&>li+li]:border-t [&>li+li]:border-haku-divider-subtle",
      "has-[>li[data-empty]:only-child]:border-dashed has-[>li[data-empty]:only-child]:bg-transparent",
      refused && "border-dashed opacity-64")}>
    {children}
    <EmptyRow text={empty} />
  </ul>
}

/** An empty card stays a drop target, and says what it's for. */
function EmptyRow({ text }: { text: string }) {
  return <li data-empty className="hidden h-10 items-center justify-center rounded-lg text-xs text-haku-secondary only:flex">{text}</li>
}

function ListRow({ row, draggable, action, note, onHandleKey, position }: {
  row: Row; draggable: boolean; action: ReactNode; note: ReactNode
  onHandleKey?: (event: KeyboardEvent) => void; position?: string
}) {
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.value, disabled: !draggable })
  return <li ref={setNodeRef} data-row={row.value} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    className="relative flex min-h-10 items-center gap-2 pe-1 ps-1 data-dragging:*:invisible data-dragging:bg-haku-divider-subtle/40">
    <span className="flex size-8 shrink-0 items-center justify-center">{draggable && (row.shown
      // In Shown the handle is a tab stop: the arrow keys move the row. In Hidden order means nothing, so only the pointer drags.
      ? <button ref={setActivatorNodeRef} type="button" data-drag-handle aria-label={`Reorder ${row.label}`}
        aria-roledescription="sortable" aria-describedby={attributes["aria-describedby"]} aria-description={position ? `Position ${position}` : undefined}
        onKeyDown={onHandleKey} {...listeners}
        className="flex size-8 cursor-grab touch-none items-center justify-center rounded-md text-haku-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing sm:size-7">
        <StudioIcon icon={DragDropVerticalIcon} className="size-4" aria-hidden />
      </button>
      : <span ref={setActivatorNodeRef} data-drag-handle aria-hidden {...listeners}
        className="flex size-8 cursor-grab touch-none items-center justify-center rounded-md text-haku-secondary active:cursor-grabbing sm:size-7">
        <StudioIcon icon={DragDropVerticalIcon} className="size-4" />
      </span>)}</span>
    <RowLabel row={row} />
    {note}
    {action}
  </li>
}

function RowLabel({ row }: { row: Row }) {
  const dim = !row.shown || !row.known
  return <span className={cn("flex min-w-0 flex-1 items-center gap-2", dim && "text-haku-secondary")}>
    {row.icon && isIconName(row.icon) && <HakuIcon name={row.icon} className={cn("size-4 shrink-0", dim && "opacity-64")} />}
    <span data-row-label className="truncate" title={row.label}>{row.label}</span>
  </span>
}

/** The row under the pointer while it's dragged: drawn above both cards, so it never hides behind the one it enters. */
function RowView({ row }: { row: Row; lifted: true }) {
  return <div className="flex min-h-10 cursor-grabbing items-center gap-2 rounded-lg border text-sm border-haku-divider bg-haku-raised pe-1 ps-1 shadow-lg">
    <span className="flex size-8 shrink-0 items-center justify-center text-haku-secondary sm:size-7"><StudioIcon icon={DragDropVerticalIcon} className="size-4" aria-hidden /></span>
    <RowLabel row={row} />
  </div>
}

/** Hide or Show at a row's end. When it can't act it stays focusable, so its tooltip can say why. */
function RowAction({ icon, label, onClick, reason }: { icon: StudioGlyph; label: string; onClick: () => void; reason: string | null }) {
  const button = <Button variant="ghost" size="icon-sm" data-row-action aria-label={label}
    aria-disabled={reason ? true : undefined} className={cn("text-haku-secondary", reason && "cursor-not-allowed opacity-64")}
    onClick={reason ? undefined : onClick}>
    <StudioIcon icon={icon} aria-hidden />
  </Button>
  if (!reason) return button
  return <Tooltip>
    <TooltipTrigger render={button} />
    <TooltipPopup role="tooltip" side="top">{reason}</TooltipPopup>
  </Tooltip>
}

/** Why a row can't be used, as an icon so a long label keeps its room; hover or focus shows the words, which are also its name. */
function NoteIcon({ note, icon }: { note: string; icon: StudioGlyph }) {
  return <Tooltip>
    <TooltipTrigger render={<span role="img" aria-label={note} tabIndex={0}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-haku-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-7" />}>
      <StudioIcon icon={icon} size={16} aria-hidden />
    </TooltipTrigger>
    <TooltipPopup role="tooltip" side="top">{note}</TooltipPopup>
  </Tooltip>
}
