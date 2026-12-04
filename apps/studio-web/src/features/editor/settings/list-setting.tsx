// An ordered checklist (ADR-035): tick the items to show and drag the ticked ones into order. A null value follows the
// device, so the ticks mirror what it offers until the Owner changes something.
import { useRef, useState, type KeyboardEvent } from "react"
import { closestCenter, DndContext, PointerSensor, useDndMonitor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { DotsSixVerticalIcon, ProhibitIcon, WarningCircleIcon } from "@phosphor-icons/react"
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { Checkbox } from "@/components/ui/checkbox"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { cn } from "@/lib/utils"
import { fieldLabel, isIconName, reportedAt, type SettingContext } from "./setting-field"

type ListDeclaration = Extract<V2SettingDeclaration, { kind: "list" }>
type Row = { value: string; label: string; icon?: string; ticked: boolean; offered: boolean; known: boolean }

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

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
  const available = Array.isArray(choices)
    ? choices.map(choice => ({ ...choice, icon: choice.icon as string | undefined }))
    : (live(choices.from.input, choices.from.field) ?? []).map(item => ({ value: item, label: item, icon: undefined as string | undefined }))
  // Fixed choices the unit doesn't report can't be ticked. Without a bound unit nothing is known, so nothing is held back.
  const offeredList = declaration.offeredBy ? live(declaration.offeredBy.input, declaration.offeredBy.field) : null
  const offered = (item: string) => offeredList === null || offeredList.includes(item)

  // Until the resource reports its options nothing is known, so saved items show neutrally instead of "No longer offered".
  // An unbound input needs a resource; a bound one is waiting for the device.
  const unbound = fromInput && live(choices.from.input, choices.from.field) === null
  const bound = fromInput && (context.boundInputs ?? Object.keys(context.boundValues ?? {})).includes(choices.from.input)
  const following = value === null
  const explicit = Array.isArray(value) ? strings(value) : []
  const ticked = following ? available.filter(choice => offered(choice.value)).slice(0, declaration.max).map(choice => choice.value) : explicit
  const known = new Map(available.map(choice => [choice.value, choice]))
  const rows: Row[] = [
    ...ticked.map(item => ({ value: item, label: known.get(item)?.label ?? item, icon: known.get(item)?.icon, ticked: true,
      offered: unbound || (known.has(item) && offered(item)), known: unbound || known.has(item) })),
    ...available.filter(choice => !ticked.includes(choice.value)).map(choice => ({ ...choice, ticked: false, offered: offered(choice.value), known: true })),
  ]
  const atMax = ticked.length >= declaration.max
  const atMin = ticked.length <= (declaration.min ?? 0)

  // The pointer drags. The keyboard moves with the arrow keys on the handle, as the page cards do, and Enter or Space
  // opens the Move menu: a keyboard drag sensor would claim the same keys as the menu (HAK-149).
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [announcement, setAnnouncement] = useState("")
  const move = (from: number, to: number) => {
    if (to < 0 || to >= ticked.length || from === to) return
    onChange(arrayMove(ticked, from, to))
    setAnnouncement(`${known.get(ticked[from]!)?.label ?? ticked[from]} moved to position ${to + 1} of ${ticked.length}.`)
  }
  const end = ({ active, over }: DragEndEvent) => { if (over) move(ticked.indexOf(String(active.id)), ticked.indexOf(String(over.id))) }
  // A list that follows the device by default goes back to following it when emptied, rather than saving a list of nothing.
  const follows = declaration.default === null
  const commit = (next: string[]) => onChange(next.length === 0 && follows ? null : next)
  const toggle = (item: string, on: boolean) => commit(on ? [...ticked, item] : ticked.filter(other => other !== item))

  return <div role="group" aria-labelledby={labelId} className="grid grid-cols-1 gap-1.5">
    <div className="flex items-baseline justify-between gap-2">
      <span id={labelId} className={cn(fieldLabel, "wrap-anywhere")}>{declaration.label}</span>
      <span className="shrink-0 font-mono text-xs text-haku-secondary">{ticked.length} of {declaration.max}</span>
    </div>
    {following && <p className="text-xs text-haku-secondary">Following the device</p>}
    {follows && !following && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange(null)}>Follow the device</Button>}
    {unbound && <p className="text-xs text-haku-secondary">{bound ? "Waiting for the device's options" : "Choose a resource first"}</p>}
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
      accessibility={{
        screenReaderInstructions: { draggable: "Press the up or down arrow key to move the item, or Enter for the Move menu." },
        announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
      }}>
      <SortableContext items={ticked} strategy={verticalListSortingStrategy}>
        <ul className="grid grid-cols-1 gap-1">
          {rows.map(row => {
            const index = ticked.indexOf(row.value)
            return <ListRow key={row.value} row={row} sortable={row.ticked} first={index === 0} last={index === ticked.length - 1}
              disabled={!row.ticked && (atMax || !row.offered)} lockedOn={row.ticked && row.known && row.offered && atMin && (declaration.min ?? 0) > 0}
              onToggle={on => toggle(row.value, on)} onMove={offset => move(index, index + offset)}
              onRemove={() => commit(ticked.filter(other => other !== row.value))} />
          })}
        </ul>
      </SortableContext>
    </DndContext>
    <p role="status" className="sr-only">{announcement}</p>
  </div>
}

function ListRow({ row, sortable, first, last, disabled, lockedOn, onToggle, onMove, onRemove }: {
  row: Row; sortable: boolean; first: boolean; last: boolean; disabled: boolean; lockedOn: boolean
  onToggle: (on: boolean) => void; onMove: (offset: number) => void; onRemove: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.value, disabled: !sortable })
  // The handle is also the Move menu's trigger. A pointer press starts a drag, so the menu opens when a press ends without a
  // drag (on pointerup: dnd-kit swallows the first click after a drag), not on the press itself (Base UI opens a menu on mousedown); keys open it as usual.
  const [open, setOpen] = useState(false)
  const dragged = useRef(false)
  const openAtPress = useRef(false)
  const press = (event: React.PointerEvent<HTMLButtonElement>) => { openAtPress.current = open; listeners?.onPointerDown?.(event) }
  const release = (event: React.PointerEvent) => { if (event.button === 0 && !dragged.current && !openAtPress.current) setOpen(true) }
  const change = (next: boolean, details: { event?: Event }) => {
    const pointer = details.event?.type === "mousedown" || details.event?.type === "pointerdown"
    if (next && (pointer || dragged.current)) return
    setOpen(next)
  }
  const settle = () => { setTimeout(() => { dragged.current = false }) }
  useDndMonitor({ onDragStart: () => { dragged.current = true; setOpen(false) }, onDragEnd: settle, onDragCancel: settle })
  // Up and down move the item. The menu button would open on them too, so its own handling is skipped for these keys.
  const arrow = (event: KeyboardEvent & { preventBaseUIHandler?: () => void }) => {
    const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
    if (!offset) return
    event.preventDefault()
    event.preventBaseUIHandler?.()
    onMove(offset)
  }
  const note = !row.known ? "No longer offered" : !row.offered ? "Not offered by this unit" : null
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
    className={cn("relative flex items-center gap-1 rounded-md", isDragging && "z-10 bg-haku-surface shadow-md")}>
    <span className="size-8 shrink-0">{sortable && <Menu open={open} onOpenChange={change}>
      <MenuTrigger render={<Button ref={setActivatorNodeRef} variant="ghost" size="icon-sm" aria-label={`Reorder ${row.label}`}
        className="cursor-grab touch-none text-haku-secondary active:cursor-grabbing" {...attributes} {...listeners} />} onPointerDown={press} onPointerUp={release} onKeyDown={arrow}>
        <StudioIcon icon={DotsSixVerticalIcon} />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuItem disabled={first} onClick={() => onMove(-1)}>Move up</MenuItem>
        <MenuItem disabled={last} onClick={() => onMove(1)}>Move down</MenuItem>
      </MenuPopup>
    </Menu>}</span>
    {row.known
      ? <><label className={cn("flex min-w-0 flex-1 items-center gap-2", disabled && "opacity-64")}>
        <Checkbox checked={row.ticked} disabled={disabled || lockedOn} onCheckedChange={checked => onToggle(checked === true)} />
        {row.icon && isIconName(row.icon) && <HakuIcon name={row.icon} className="size-4 shrink-0" />}
        <span className="truncate" title={row.label}>{row.label}</span>
      </label>
        {note && <NoteIcon note={note} icon={ProhibitIcon} />}</>
      : <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 flex-1 truncate" title={row.label}>{row.label}</span>
        <NoteIcon note={note!} icon={WarningCircleIcon} />
        <Button variant="ghost" size="sm" onClick={onRemove}>Remove</Button>
      </div>}
  </li>
}

/** Why a row can't be used, as an icon so a long label keeps its room; hover or focus shows the words, which are also its name. */
function NoteIcon({ note, icon }: { note: string; icon: typeof ProhibitIcon }) {
  return <Tooltip>
    <TooltipTrigger render={<span role="img" aria-label={note} tabIndex={0}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-haku-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />}>
      <StudioIcon icon={icon} size={16} aria-hidden />
    </TooltipTrigger>
    <TooltipPopup role="tooltip" side="top">{note}</TooltipPopup>
  </Tooltip>
}
