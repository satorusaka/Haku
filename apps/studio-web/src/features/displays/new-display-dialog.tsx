import { useId, useRef, useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { studioApi, type Display, type Space } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useMediaQuery } from "@/shell/use-media-query"

export function NewDisplayDialog({ spaces, defaultSpace, open, onOpenChange, onDismissed, onCreated, finalFocus }: {
  spaces: Space[]
  defaultSpace: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismissed: () => void
  onCreated: (display: Display) => void
  finalFocus: () => HTMLElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const [name, setName] = useState("")
  const [spaceId, setSpaceId] = useState(defaultSpace)
  const [submitted, setSubmitted] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const spaceTrigger = useRef<HTMLButtonElement>(null)
  const activeRequest = useRef(false)
  const queryClient = useQueryClient()
  const options = spaces.map(space => ({ value: space.id, label: space.name }))

  const create = useMutation({
    mutationFn: ({ space, name }: { space: string; name: string }) => studioApi.createDisplay(space, name),
    onSuccess: display => {
      queryClient.setQueryData(keys.display(display.id), display)
      void queryClient.invalidateQueries({ queryKey: keys.displays(display.spaceId) })
      onCreated(display)
    },
    onSettled: () => { activeRequest.current = false },
  })
  const issues = fieldIssues(create.error)
  const nameError = issues.name ?? (submitted && !name.trim() ? "Enter a display name." : undefined)
  const spaceError = submitted && !spaceId ? "Choose a Space." : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeRequest.current) return
    setSubmitted(true)
    if (!name.trim()) return input.current?.focus()
    if (!spaceId) return spaceTrigger.current?.focus()
    activeRequest.current = true
    create.mutate({ space: spaceId, name: name.trim() })
  }

  return (
    <ResponsiveOverlay phone={phone} open={open}
      onOpenChange={next => { if (!activeRequest.current) onOpenChange(next) }}
      onOpenChangeComplete={next => { if (!next) onDismissed() }}
      title="New display" description="Design its pages now and pair a screen to it later."
      initialFocus={phone ? undefined : input} finalFocus={finalFocus}
      footer={<>
        <Button variant="ghost" disabled={create.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="jade" type="submit" form={formId} loading={create.isPending}>Create display</Button>
      </>}
    >
      <form className="grid gap-4" id={formId} onSubmit={submit} noValidate>
        {create.isError && <Alert variant="error">{problemMessage(create.error, "create-display")}</Alert>}
        <Field invalid={Boolean(nameError)}>
          <FieldLabel>Display name</FieldLabel>
          <Input ref={input} name="name" type="text" value={name} maxLength={120}
            onChange={event => { setName(event.target.value); if (create.isError) create.reset() }}
            placeholder="Desk clock" required />
          {nameError ? <FieldError match>{nameError}</FieldError> :
            <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>}
        </Field>
        {defaultSpace === null && <Field invalid={Boolean(spaceError)}>
          <FieldLabel>Space</FieldLabel>
          <Select items={options} value={spaceId} onValueChange={setSpaceId} required>
            <SelectTrigger ref={spaceTrigger}><SelectValue placeholder="Choose a Space" /></SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>
              {options.map(space => <SelectItem key={space.value} value={space.value}>{space.label}</SelectItem>)}
            </SelectPopup>
          </Select>
          {spaceError && <FieldError match>{spaceError}</FieldError>}
        </Field>}
      </form>
    </ResponsiveOverlay>
  )
}
