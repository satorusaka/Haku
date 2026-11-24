import { useEffect, useRef, useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RequestError } from "@haku/browser"
import { Alert02Icon } from "@hugeicons/core-free-icons"

import { studioApi, type Display, type Space } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { ResponsiveDialog } from "@/components/haku/responsive-dialog"
import { Icon } from "@/components/icon"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type NewDisplayDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Spaces the Owner can create displays in (active only). */
  spaces: Space[]
  /** The fleet's Space filter, or null for All Spaces. */
  filteredSpaceId: string | null
  onCreated: (display: Display) => void
}

/**
 * F2 · New display. The Space comes from the filter or the only eligible Space; with All Spaces and
 * several eligible Spaces, a required Space field appears with nothing preselected (D1).
 */
export function NewDisplayDialog({ open, onOpenChange, spaces, filteredSpaceId, onCreated }: NewDisplayDialogProps) {
  const queryClient = useQueryClient()
  const implicitSpace = filteredSpaceId ?? (spaces.length === 1 ? spaces[0]!.id : null)
  const [name, setName] = useState("")
  const [spaceId, setSpaceId] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const create = useMutation({
    mutationFn: (input: { spaceId: string; name: string }) => studioApi.createDisplay(input.spaceId, input.name),
    onSuccess: async display => {
      await queryClient.invalidateQueries({ queryKey: keys.displays(display.spaceId) })
      onCreated(display)
    },
  })

  // Fresh form each time the dialog opens.
  useEffect(() => {
    if (!open) return
    setName("")
    setSpaceId(null)
    setTouched(false)
    setSubmitted(false)
    create.reset()
  }, [open])

  const targetSpace = implicitSpace ?? spaceId
  const issues = fieldIssues(create.error)
  const nameError = name.trim() ? (issues.name ?? null) : "Enter a name for the display."
  const spaceError =
    create.error instanceof RequestError && create.error.problem.code === "SPACE_UNAVAILABLE"
      ? problemMessage(create.error, "create-display")
      : targetSpace
        ? null
        : "Choose the Space this display belongs to."
  const showName = (submitted || touched) && nameError
  const showSpace = submitted && !implicitSpace && spaceError
  const formError =
    create.error && !issues.name && !(create.error instanceof RequestError && create.error.problem.code === "SPACE_UNAVAILABLE")
      ? problemMessage(create.error, "create-display")
      : null

  function submit(event?: FormEvent) {
    event?.preventDefault()
    setSubmitted(true)
    if (!name.trim()) return nameRef.current?.focus()
    if (!targetSpace) return
    create.mutate({ spaceId: targetSpace, name: name.trim() })
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={next => !create.isPending && onOpenChange(next)}
      title="New display"
      description="Name the screen. You can pair a browser next."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="new-display-form" loading={create.isPending}>
            Create display
          </Button>
        </>
      }
    >
      <form id="new-display-form" className="grid gap-5" onSubmit={submit} noValidate>
        {formError ? (
          <Alert variant="danger" role="alert">
            <Icon icon={Alert02Icon} />
            <AlertTitle>{formError}</AlertTitle>
          </Alert>
        ) : null}
        <Field data-invalid={showName ? true : undefined}>
          <FieldLabel htmlFor="new-display-name">Display name</FieldLabel>
          <Input
            ref={nameRef}
            id="new-display-name"
            autoFocus
            maxLength={120}
            autoComplete="off"
            value={name}
            aria-invalid={showName ? true : undefined}
            aria-describedby={showName ? "new-display-name-error" : "new-display-name-hint"}
            onChange={event => {
              setName(event.target.value)
              if (create.error) create.reset()
            }}
            onBlur={() => setTouched(true)}
          />
          {showName ? (
            <FieldError id="new-display-name-error">{nameError}</FieldError>
          ) : (
            <FieldDescription id="new-display-name-hint">Shown in Studio. Renaming never changes the launch address.</FieldDescription>
          )}
        </Field>
        {implicitSpace ? null : (
          <Field data-invalid={showSpace ? true : undefined}>
            <FieldLabel htmlFor="new-display-space">Space</FieldLabel>
            <Select
              items={spaces.map(space => ({ value: space.id, label: space.name }))}
              value={spaceId}
              onValueChange={value => {
                setSpaceId(value as string | null)
                if (create.error) create.reset()
              }}
            >
              <SelectTrigger
                id="new-display-space"
                className="w-full"
                aria-invalid={showSpace ? true : undefined}
                aria-describedby={showSpace ? "new-display-space-error" : "new-display-space-hint"}
              >
                <SelectValue placeholder="Choose a Space" />
              </SelectTrigger>
              <SelectContent>
                {spaces.map(space => (
                  <SelectItem key={space.id} value={space.id}>
                    {space.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {showSpace ? (
              <FieldError id="new-display-space-error">{spaceError}</FieldError>
            ) : (
              <FieldDescription id="new-display-space-hint">Editors in this Space can edit and publish the display.</FieldDescription>
            )}
          </Field>
        )}
      </form>
    </ResponsiveDialog>
  )
}
