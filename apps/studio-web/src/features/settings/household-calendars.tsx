import { useState, type KeyboardEvent } from "react"
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Add01Icon, Calendar01Icon, MinusSignCircleIcon } from "@hugeicons/core-free-icons"
import type { V1HouseholdDefaultsDocument, V1HouseholdSource } from "@haku/contracts"
import { problemMessage } from "@/api/errors"
import { useHouseholdDefaults, useSetHouseholdDefaults } from "@/api/queries"
import { DragHandle } from "@/components/haku/drag-handle"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { SettingsRow, SettingsSection } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { CalendarSwatch } from "@/features/integrations/calendar-color"
import { LiveShell } from "@/features/live-shell"
import { useMediaQuery } from "@/shell/use-media-query"

// Settings › Calendars (P-HAK-17): the household's calendars, in the order widgets that follow the household list them.

export default function HouseholdCalendars() {
  const defaults = useHouseholdDefaults()
  const desktop = useMediaQuery("(width >= 1024px)")
  return <LiveShell title="Calendars" section="settings" detail>
    <header className="px-4 pt-4 pb-3 sm:px-6 lg:px-10 lg:pt-7 lg:pb-6">
      {!desktop && <ParentCrumb to="/settings" label="Settings" />}
      <h1 className="text-2xl leading-8 font-normal">Calendars</h1>
    </header>
    <div className="grid max-w-2xl gap-6 px-4 pb-8 text-sm sm:px-6 lg:px-10">
      {defaults.isPending ? <p role="status" className="flex items-center gap-2 text-haku-secondary"><Spinner />Loading calendars…</p>
        : defaults.isError ? <Alert variant="error">{problemMessage(defaults.error)}</Alert>
        : <CalendarList defaults={defaults.data} />}
    </div>
  </LiveShell>
}

function CalendarList({ defaults }: { defaults: V1HouseholdDefaultsDocument }) {
  const save = useSetHouseholdDefaults()
  const [announcement, setAnnouncement] = useState("")
  const sources = new Map(defaults.sources.calendars.map(item => [item.id, item]))
  const listed = defaults.calendars.flatMap(id => sources.get(id) ?? [])
  const addable = defaults.sources.calendars.filter(item => item.id !== defaults.holidayCalendar && !defaults.calendars.includes(item.id))
  const commit = (next: Partial<V1HouseholdDefaultsDocument>) => {
    const { resolved: _resolved, sources: _sources, ...chosen } = { ...defaults, ...next }
    save.mutate(chosen)
  }
  const add = (item: V1HouseholdSource) => {
    commit({ calendars: [...defaults.calendars, item.id] })
    setAnnouncement(`${item.label} added.`)
  }
  const remove = (item: V1HouseholdSource) => {
    commit({ calendars: defaults.calendars.filter(id => id !== item.id) })
    setAnnouncement(`${item.label} removed.`)
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= listed.length) return
    commit({ calendars: arrayMove(listed, from, to).map(item => item.id) })
    setAnnouncement(`${listed[from]!.label} moved to position ${to + 1} of ${listed.length}.`)
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    move(listed.findIndex(item => item.id === active.id), listed.findIndex(item => item.id === over.id))
  }

  return <>
    {save.isError && <Alert variant="error">{problemMessage(save.error)}</Alert>}
    <section aria-label="Household calendars" className="grid gap-2">
      <div className="flex items-center justify-between gap-3 px-0.5">
        <h3 className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Household</h3>
        <Menu>
          <MenuTrigger render={<Button variant="ghost" size="sm" disabled={!addable.length} />}>
            <StudioIcon icon={Add01Icon} aria-hidden />Add
          </MenuTrigger>
          <MenuPopup align="end">
            {addable.map(item => <MenuItem key={item.id} closeOnClick onClick={() => add(item)}>
              {item.color && <CalendarSwatch color={item.color} />}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              <span className="text-xs text-haku-secondary">{item.integrationName}</span>
            </MenuItem>)}
          </MenuPopup>
        </Menu>
      </div>
      {listed.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={end}
        accessibility={{
          screenReaderInstructions: { draggable: "Press the up or down arrow key to move the calendar, or drag it." },
          announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
        }}>
        <SortableContext items={listed.map(item => item.id)} strategy={verticalListSortingStrategy}>
          <ul aria-label="Household calendars" className="overflow-hidden rounded-xl border border-haku-divider-subtle bg-card [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle">
            {listed.map((item, index) => <CalendarRow key={item.id} item={item} position={`${index + 1} of ${listed.length}`}
              onKey={event => {
                const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0
                if (!offset) return
                event.preventDefault()
                move(index, index + offset)
                requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-calendar="${globalThis.CSS.escape(item.id)}"] [data-drag-handle]`)?.focus())
              }}
              onRemove={() => remove(item)} />)}
          </ul>
        </SortableContext>
      </DndContext>
        : <div className="rounded-xl border border-haku-divider-subtle bg-card">
          <EmptyState icon={<StudioIcon icon={Calendar01Icon} />} title="No calendars" />
        </div>}
      <p role="status" className="sr-only">{announcement}</p>
    </section>

    <SettingsSection title="New calendars">
      <SettingsRow icon={Add01Icon} label="Add new calendars">
        <Switch aria-label="Add new calendars" checked={defaults.addNewCalendars} onCheckedChange={checked => commit({ addNewCalendars: checked === true })} />
      </SettingsRow>
    </SettingsSection>
  </>
}

function CalendarRow({ item, position, onKey, onRemove }: {
  item: V1HouseholdSource; position: string; onKey: (event: KeyboardEvent) => void; onRemove: () => void
}) {
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return <li ref={setNodeRef} data-calendar={item.id} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    className="relative flex min-h-14 items-center gap-3 bg-card px-2 py-2 data-dragging:z-10 data-dragging:shadow-lg">
    <DragHandle label={`Reorder ${item.label}`} position={position} activatorRef={setActivatorNodeRef} listeners={listeners}
      describedBy={attributes["aria-describedby"]} onKeyDown={onKey} className="size-8 shrink-0 sm:size-8" />
    {item.color && <CalendarSwatch color={item.color} />}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{item.label}</span>
      <span className="block truncate text-xs text-haku-secondary">{item.enabled ? item.integrationName : `${item.integrationName} · Off`}</span>
    </span>
    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.label}`} className="text-haku-secondary" onClick={onRemove}>
      <StudioIcon icon={MinusSignCircleIcon} aria-hidden />
    </Button>
  </li>
}
