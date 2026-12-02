import { useMutation, useQueryClient } from "@tanstack/react-query"
import { TrashIcon, PencilSimpleIcon } from "@phosphor-icons/react"
import { useId, useRef, useState, type FormEvent } from "react"
import { useNavigate } from "react-router"
import { studioApi, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { ActionMenu } from "@/components/haku/action-menu"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MenuItem, MenuSeparator } from "@/components/ui/menu"
import { useMediaQuery } from "@/shell/use-media-query"

export function DisplayActions({ display }: { display: Display }) {
  const [action, setAction] = useState<"rename" | "retire" | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function show(next: "rename" | "retire") {
    setAction(next)
    setOpen(true)
  }
  return <>
    <ActionMenu label="Display actions" triggerRef={trigger}>
      <MenuItem closeOnClick onClick={() => show("rename")}><StudioIcon icon={PencilSimpleIcon} />Rename display</MenuItem>
      <MenuSeparator />
      <MenuItem closeOnClick variant="destructive" onClick={() => show("retire")}><StudioIcon icon={TrashIcon} />Retire display</MenuItem>
    </ActionMenu>
    {action && <DisplayActionDialog display={display} retire={action === "retire"} open={open}
      setOpen={setOpen} onDismissed={() => setAction(null)} finalFocus={() => trigger.current} />}
  </>
}

function DisplayActionDialog({ display, retire, open, setOpen, onDismissed, finalFocus }: {
  display: Display
  retire: boolean
  open: boolean
  setOpen: (open: boolean) => void
  onDismissed: () => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const navigate = useNavigate()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [name, setName] = useState(display.name)
  const [submitted, setSubmitted] = useState(false)
  const normalized = name.trim()
  const valid = Boolean(normalized) && !/[\p{Cc}\p{Cs}]/u.test(normalized)
  const displayKey = keys.display(display.id)
  const fleetKey = keys.displays(display.spaceId)
  const change = useMutation({
    mutationFn: async () => {
      if (!retire) return studioApi.renameDisplay(display.id, normalized)
      await studioApi.retireDisplay(display.id)
      return null
    },
    onSuccess: async result => {
      await Promise.all([client.cancelQueries({ queryKey: displayKey }), client.cancelQueries({ queryKey: fleetKey })])
      client.setQueryData<Display[]>(fleetKey, current => result
        ? current?.map(item => item.id === result.id ? result : item)
        : current?.filter(item => item.id !== display.id))
      void client.invalidateQueries({ queryKey: fleetKey })
      if (result) {
        client.setQueryData(displayKey, result)
        void client.invalidateQueries({ queryKey: displayKey, exact: true })
        setOpen(false)
      } else {
        navigate(`/displays?space=${display.spaceId}`, { replace: true })
      }
    },
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!retire && !valid) return nameInput.current?.focus()
    pending.current = true
    try {
      await change.mutateAsync()
    } catch {
      // Retain the form and show the server error.
    } finally {
      pending.current = false
    }
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} initialFocus={retire ? cancel : nameInput} finalFocus={finalFocus}
    title={retire ? `Retire ${display.name}?` : "Rename display"}
    description={retire ? "Haku removes this display from the fleet, revokes browser access, and invalidates unused pairing links."
      : "The new name appears in Studio. The launch URL and browser pairing stay the same."}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button type="submit" form={formId} loading={change.isPending} variant={retire ? "destructive-outline" : "jade"}>
        {retire ? "Retire display" : "Save name"}
      </Button>
    </>}>
    <form id={formId} className="grid gap-4" onSubmit={event => void submit(event)} noValidate>
      {!retire && <Field invalid={submitted && !valid}>
        <FieldLabel>Display name</FieldLabel>
        <Input ref={nameInput} value={name} onChange={event => { setName(event.target.value); change.reset() }}
          maxLength={120} disabled={change.isPending} required />
        {submitted && !valid && <FieldError match>Enter a valid display name.</FieldError>}
      </Field>}
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </form>
  </ResponsiveOverlay>
}
