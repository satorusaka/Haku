import { useEffect, useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { OTPField, OTPFieldInput } from "@/components/ui/otp-field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { validPin } from "./display-settings"

/** Owner only. The display checks the PIN itself, so its settings stay locked while it's offline (ADR-029). */
export function PinDialog({ displayId, pinSet, open, onOpenChange }: {
  displayId: string; pinSet: boolean; open: boolean; onOpenChange: (open: boolean) => void
}) {
  const client = useQueryClient()
  const [length, setLength] = useState(4)
  const [pin, setPin] = useState("")
  const change = useMutation({
    mutationFn: (next: string | null) => next === null ? studioApi.clearSettingsPin(displayId) : studioApi.setSettingsPin(displayId, next),
    onSuccess: saved => { client.setQueryData(keys.settings(displayId), saved); onOpenChange(false) },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    if (pin.length === length && validPin(pin)) change.mutate(pin)
  }
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setPin("") }
  }
  const reset = change.reset
  useEffect(() => { if (open) reset() }, [open, reset])
  return <Dialog open={open} onOpenChange={next => { if (!change.isPending) onOpenChange(next) }}>
    <DialogPopup showCloseButton={false} className="max-w-[440px]">
      <form onSubmit={submit}>
        <DialogHeader>
          <DialogTitle>{pinSet ? "Change settings PIN" : "Set a settings PIN"}</DialogTitle>
          <DialogDescription>The display asks for this PIN before its settings open. Anyone can still use its pages.</DialogDescription>
          <div className="grid justify-items-start gap-4 pt-2">
          <ToggleGroup aria-label="PIN length" variant="outline" size="sm" value={[String(length)]}
            onValueChange={next => { const picked = Number(next.at(-1)); if (picked && picked !== length) { setLength(picked); setPin("") } }}>
            <ToggleGroupItem value="4">4 digits</ToggleGroupItem>
            <ToggleGroupItem value="6">6 digits</ToggleGroupItem>
          </ToggleGroup>
          <Field>
          <FieldLabel>New PIN</FieldLabel>
          <OTPField key={length} length={length} value={pin} onValueChange={setPin} mask validationType="numeric" inputMode="numeric" size="lg" autoComplete="off">
            {Array.from({ length }, (_, index) => <OTPFieldInput key={index} aria-label={index ? `Digit ${index + 1}` : undefined} />)}
          </OTPField>
          </Field>
          {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
          </div>
        </DialogHeader>
        <DialogFooter>
          {pinSet && <Button type="button" variant="destructive-outline" className="sm:me-auto" disabled={change.isPending}
            onClick={() => change.mutate(null)}>Remove PIN</Button>}
          <DialogClose render={<Button variant="ghost" disabled={change.isPending} />}>Cancel</DialogClose>
          <Button type="submit" variant="jade" disabled={pin.length !== length} loading={change.isPending}>Save PIN</Button>
        </DialogFooter>
      </form>
    </DialogPopup>
  </Dialog>
}
