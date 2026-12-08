import { AlertCircleIcon, Calendar03Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState, type FormEvent } from "react"
import { studioApi, type CalendarSet } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useMediaQuery } from "@/shell/use-media-query"
import { refreshIntegrations } from "./data"

// Calendar sets (HA round-out, part 3): the Owner merges calendars from any integration into one calendar that a
// Calendar widget binds. Haku does the merging, so a set can mix Home Assistant with any other calendar source.
const keys = { sets: ["calendar-sets"] as const, sources: ["calendar-sets", "sources"] as const }
const maxCalendars = 8
const availabilityNote = { ready: "", stale: " (not updating)", unavailable: " (unavailable)", retired: " (removed)" } as const

export function CalendarSetsSection() {
  const sets = useQuery({ queryKey: keys.sets, queryFn: ({ signal }) => studioApi.calendarSets(signal), refetchInterval: 15_000 })
  const sources = useQuery({ queryKey: keys.sources, queryFn: ({ signal }) => studioApi.calendarSources(signal) })
  const [editing, setEditing] = useState<CalendarSet | "new" | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  // Nothing to merge until some integration reports calendars.
  if (!sets.data?.length && !sources.data?.length) return null
  const edit = (set: CalendarSet | "new", button: HTMLButtonElement) => {
    trigger.current = button
    setEditing(set)
    setOpen(true)
  }
  return <div className="px-4 py-6 sm:px-6 lg:px-10">
    <DetailSection title="Calendar sets"
      footer={<Button variant="outline" onClick={event => edit("new", event.currentTarget)}>
        <StudioIcon icon={PlusSignIcon} aria-hidden />New calendar set
      </Button>}>
      {sets.isError ? <p className="px-4 py-3 text-sm text-haku-secondary">{problemMessage(sets.error)}</p>
        : !sets.data?.length ? <p className="px-4 py-3 text-sm text-haku-secondary">
          Merge calendars from any integration into one agenda. Bind a set to a Calendar widget like any calendar.
        </p>
        : <ul aria-label="Calendar sets">
          {sets.data.map(set => <li key={set.id} className="flex min-h-11 items-center gap-3 border-b border-haku-divider-subtle px-4 py-2 last:border-b-0">
            <StudioIcon icon={Calendar03Icon} aria-hidden className="shrink-0 text-haku-tertiary" />
            <span className="min-w-0 flex-1">
              <span className="block wrap-anywhere">{set.name}</span>
              <span className="block text-xs text-haku-secondary wrap-anywhere">
                {set.sources.map(source => source.label + availabilityNote[source.availability]).join(" · ")}
              </span>
            </span>
            <Button variant="ghost" size="sm" aria-label={`Edit ${set.name}`} onClick={event => edit(set, event.currentTarget)}>Edit</Button>
          </li>)}
        </ul>}
    </DetailSection>
    {editing && <CalendarSetDialog set={editing === "new" ? null : editing} open={open} onOpenChange={setOpen}
      finalFocus={() => trigger.current} onDismissed={() => setEditing(null)} />}
  </div>
}

function CalendarSetDialog({ set, open, onOpenChange, finalFocus, onDismissed }: {
  set: CalendarSet | null
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null
  onDismissed: () => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const client = useQueryClient()
  const sources = useQuery({ queryKey: keys.sources, queryFn: ({ signal }) => studioApi.calendarSources(signal) })
  const [name, setName] = useState(set?.name ?? "")
  // In the order chosen: a calendar's place in the set picks its colour on displays.
  const [chosen, setChosen] = useState<string[]>(set?.sources.map(source => source.resourceId) ?? [])
  const [submitted, setSubmitted] = useState(false)
  const done = () => {
    void client.invalidateQueries({ queryKey: keys.sets })
    void refreshIntegrations(client)
    onOpenChange(false)
  }
  const save = useMutation({ mutationFn: () => studioApi.saveCalendarSet({ name: name.trim(), sources: chosen }, set?.id), onSuccess: done })
  const remove = useMutation({ mutationFn: () => studioApi.deleteCalendarSet(set!.id), onSuccess: done })
  const busy = save.isPending || remove.isPending
  const validName = Boolean(name.trim()) && !/[\p{Cc}\p{Cs}]/u.test(name)
  // A calendar that has left its integration still shows, so it can be taken out.
  const listed = [
    ...(sources.data ?? []),
    ...(set?.sources ?? []).filter(source => !sources.data?.some(item => item.resourceId === source.resourceId))
      .map(source => ({ resourceId: source.resourceId, label: source.label, integrationName: "Unavailable" })),
  ]

  function toggle(resourceId: string, on: boolean) {
    setChosen(current => on ? [...current.filter(id => id !== resourceId), resourceId] : current.filter(id => id !== resourceId))
    save.reset()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (!validName || !chosen.length || busy) return
    save.mutate()
  }

  const error = save.error ?? remove.error
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!busy) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title={set ? "Edit calendar set" : "New calendar set"}
    description="Haku merges these calendars into one, earliest event first. Each calendar keeps its own colour on displays."
    footer={<>
      {set && <Button variant="destructive-outline" className="me-auto" disabled={busy} loading={remove.isPending}
        onClick={() => remove.mutate()}>Delete set</Button>}
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} loading={save.isPending} disabled={remove.isPending}>{set ? "Save set" : "Create set"}</Button>
    </>}>
    <form id={formId} noValidate onSubmit={submit} className="grid gap-4">
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name</FieldLabel>
        <Input value={name} onChange={event => setName(event.target.value)} maxLength={120} placeholder="Household" disabled={busy} />
        {submitted && !validName && <FieldError match>Enter a name for the set.</FieldError>}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Calendars</legend>
        {sources.isPending ? <p className="text-sm text-haku-secondary" role="status">Loading calendars…</p>
          : listed.map(source => {
            const position = chosen.indexOf(source.resourceId)
            return <label key={source.resourceId} className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={position >= 0} disabled={busy || (position < 0 && chosen.length >= maxCalendars)}
                onCheckedChange={checked => toggle(source.resourceId, checked === true)} />
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere">{source.label}</span>
                <span className="block text-xs text-haku-secondary">{source.integrationName}</span>
              </span>
              {position >= 0 && <span className="font-mono text-xs text-haku-tertiary" aria-label={`Colour ${position + 1}`}>{position + 1}</span>}
            </label>
          })}
        {submitted && !chosen.length ? <p className="text-sm text-destructive-foreground" role="alert">Choose at least one calendar.</p>
          : <p className="text-xs text-haku-secondary">Up to {maxCalendars}. The order you pick them in sets their colours.</p>}
      </fieldset>
      {error && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(error)}</AlertTitle>
      </Alert>}
    </form>
  </ResponsiveOverlay>
}
