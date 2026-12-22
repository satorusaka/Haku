import { useEffect, useMemo, useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { V1Household } from "@haku/contracts"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { parseCoordinates } from "./display-settings"

const defaultName = "Home"
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** Owner only. The server works out sunrise and sunset from this location for Automatic appearance (ADR-027). */
export function HouseholdDialog({ household, open, onOpenChange }: {
  household: V1Household | undefined; open: boolean; onOpenChange: (open: boolean) => void
}) {
  const client = useQueryClient()
  const start = () => ({
    label: household?.location?.label ?? "",
    latitude: household?.location ? String(household.location.latitude) : "",
    longitude: household?.location ? String(household.location.longitude) : "",
    timeZone: household?.location?.timeZone ?? household?.timeZone ?? browserZone(),
  })
  const [form, setForm] = useState(start)
  const [locating, setLocating] = useState("")
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
    return all.includes(form.timeZone) ? all : [form.timeZone, ...all]
  }, [form.timeZone])
  const save = useMutation({
    mutationFn: (location: Parameters<typeof studioApi.setHouseholdLocation>[0] | null) =>
      location ? studioApi.setHouseholdLocation(location) : studioApi.clearHouseholdLocation(),
    onSuccess: saved => {
      client.setQueryData(keys.household, saved)
      // Every display's schedule follows the household.
      void client.invalidateQueries({ predicate: query => query.queryKey[0] === "displays" && query.queryKey[2] === "settings" })
      onOpenChange(false)
    },
  })
  const coordinates = parseCoordinates(form.latitude, form.longitude)
  const valid = coordinates !== null

  function locate() {
    if (!navigator.geolocation) { setLocating("This browser can’t share its location. Enter the coordinates instead."); return }
    setLocating("Finding this browser’s location…")
    navigator.geolocation.getCurrentPosition(
      position => {
        setForm(current => ({ ...current, latitude: position.coords.latitude.toFixed(4), longitude: position.coords.longitude.toFixed(4), timeZone: browserZone() }))
        setLocating("")
      },
      () => setLocating("Haku couldn’t get this browser’s location. Enter the coordinates instead."),
      { timeout: 10_000, maximumAge: 600_000 },
    )
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (coordinates) save.mutate({ label: form.label.trim() || defaultName, ...coordinates, timeZone: form.timeZone })
  }
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setForm(start()); setLocating("") }
  }
  const reset = save.reset
  useEffect(() => { if (open) reset() }, [open, reset])
  return <Dialog open={open} onOpenChange={next => { if (!save.isPending) onOpenChange(next) }}>
    <DialogPopup showCloseButton={false} className="max-w-[520px]">
      <form onSubmit={submit}>
        <DialogHeader>
          <DialogTitle>Household location</DialogTitle>
          <DialogDescription>Displays set to Automatic turn light at sunrise and dark at sunset here. Haku keeps only the rounded coordinates.</DialogDescription>
          <div className="grid gap-4 pt-2">
          <Field>
            <FieldLabel>Name <span className="text-haku-secondary">(optional)</span></FieldLabel>
            <Input maxLength={120} placeholder={defaultName} value={form.label} onChange={event => setForm({ ...form, label: event.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel>Latitude</FieldLabel>
              <Input inputMode="decimal" required placeholder="1.3521" value={form.latitude} onChange={event => setForm({ ...form, latitude: event.target.value })} />
            </Field>
            <Field>
              <FieldLabel>Longitude</FieldLabel>
              <Input inputMode="decimal" required placeholder="103.8198" value={form.longitude} onChange={event => setForm({ ...form, longitude: event.target.value })} />
            </Field>
          </div>
          <div className="grid justify-items-start gap-1">
            <Button type="button" variant="outline" size="sm" onClick={locate}>Use this browser’s location</Button>
            {locating && <p role="status" className="text-xs text-haku-secondary">{locating}</p>}
          </div>
          <Field>
            <FieldLabel id="household-zone">Time zone</FieldLabel>
            <Select items={zones.map(zone => ({ value: zone, label: zone.replaceAll("_", " ") }))} value={form.timeZone}
              onValueChange={timeZone => { if (timeZone) setForm({ ...form, timeZone }) }}>
              <SelectTrigger aria-labelledby="household-zone"><SelectValue /></SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>{zones.map(zone => <SelectItem key={zone} value={zone}>{zone.replaceAll("_", " ")}</SelectItem>)}</SelectPopup>
            </Select>
            <FieldDescription>Custom light and dark times use this zone too.</FieldDescription>
          </Field>
          {save.isError && <Alert variant="error">{problemMessage(save.error)}</Alert>}
          </div>
        </DialogHeader>
        <DialogFooter>
          {household?.location && <Button type="button" variant="destructive-outline" className="sm:me-auto" disabled={save.isPending}
            onClick={() => save.mutate(null)}>Remove location</Button>}
          <DialogClose render={<Button variant="ghost" disabled={save.isPending} />}>Cancel</DialogClose>
          <Button type="submit" variant="jade" disabled={!valid} loading={save.isPending}>Save location</Button>
        </DialogFooter>
      </form>
    </DialogPopup>
  </Dialog>
}
