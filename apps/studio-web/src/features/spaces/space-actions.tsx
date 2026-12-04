import { RequestError } from "@haku/browser"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Add01Icon as PlusIcon, Archive02Icon, ArrowRight02Icon, Edit02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useId, useRef, useState, type FormEvent, type RefObject } from "react"
import { useNavigate } from "react-router"
import { studioApi, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { ActionMenu } from "@/components/haku/action-menu"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MenuItem, MenuSeparator } from "@/components/ui/menu"
import { useMediaQuery } from "@/shell/use-media-query"

type SpaceAction = { action: "create"; space?: never } | { action: "rename" | "archive"; space: Space }

const actionLabel = { create: "New Space", rename: "Rename Space", archive: "Archive Space" }

export function ManageSpace({ space, inList = false, className, archiveFocus }: {
  space?: Space
  inList?: boolean
  className?: string
  archiveFocus?: RefObject<HTMLElement | null>
}) {
  const [dialog, setDialog] = useState<SpaceAction | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const destination = useRef<string | null>(null)
  const navigate = useNavigate()
  const archivedFromList = useRef(false)

  function show(next: SpaceAction) {
    destination.current = null
    archivedFromList.current = false
    setDialog(next)
    setOpen(true)
  }

  return <>
    {space ? <ActionMenu label={inList ? `Actions for ${space.name}` : "Space actions"} triggerRef={trigger}>
      <MenuItem closeOnClick onClick={() => show({ action: "rename", space })}><StudioIcon icon={Edit02Icon} />Rename Space</MenuItem>
      <MenuSeparator />
      <MenuItem closeOnClick variant="destructive" onClick={() => show({ action: "archive", space })}>
        <StudioIcon icon={Archive02Icon} />Archive Space
      </MenuItem>
    </ActionMenu> : <Button ref={trigger} className={className} variant="jade" onClick={() => show({ action: "create" })}>
      <StudioIcon icon={PlusIcon} aria-hidden />New Space
    </Button>}
    {dialog && <SpaceDialog {...dialog} open={open} setOpen={setOpen}
      onDone={path => {
        archivedFromList.current = inList && path === "/spaces"
        destination.current = archivedFromList.current ? null : path
        setOpen(false)
      }}
      onDismissed={() => {
        setDialog(null)
        if (destination.current) navigate(destination.current)
      }}
      finalFocus={() => destination.current ? false : archivedFromList.current ? archiveFocus?.current ?? null : trigger.current} />}
  </>
}

function SpaceDialog(props: SpaceAction & {
  open: boolean
  setOpen: (open: boolean) => void
  onDone: (path: string | null) => void
  onDismissed: () => void
  finalFocus: () => HTMLElement | false | null
}) {
  const { action, space, open, setOpen, onDone, onDismissed, finalFocus } = props
  const phone = useMediaQuery("(width < 768px)")
  const [name, setName] = useState(space?.name ?? "")
  const [submitted, setSubmitted] = useState(false)
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const client = useQueryClient()
  const normalized = name.trim()
  const valid = Boolean(normalized) && !/[\p{Cc}\p{Cs}]/u.test(normalized)
  const change = useMutation({
    mutationFn: async () => {
      if (action === "create") return studioApi.createSpace(normalized)
      if (action === "rename") return studioApi.renameSpace(space.id, normalized)
      await studioApi.archiveSpace(space.id)
      return null
    },
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: keys.spaces })
      if (result) {
        client.setQueryData<Space[]>(keys.spaces, current => [...(current ?? []).filter(item => item.id !== result.id), result])
      }
      if (action === "archive") {
        // Keep the current detail and dialog mounted until navigation finishes.
        onDone("/spaces")
        return
      }
      void client.invalidateQueries({ queryKey: keys.spaces })
      onDone(action === "create" && result ? `/spaces/${result.id}` : null)
    },
  })

  const archiveBlocked = action === "archive" && change.error instanceof RequestError
    && change.error.problem.code === "SPACE_HAS_DISPLAYS"
  const spaceId = space?.id ?? ""
  const displays = useQuery({
    queryKey: keys.displays(spaceId), queryFn: ({ signal }) => studioApi.displays(spaceId, signal),
    enabled: archiveBlocked,
    staleTime: 0,
  })
  const blocking = displays.isSuccess && !displays.isFetching ? displays.data.filter(display => !display.archived) : undefined
  const blocker = blocking?.length === 1 ? blocking[0] : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (action !== "archive" && !valid) return nameInput.current?.focus()
    pending.current = true
    try {
      await change.mutateAsync()
    } catch {
      // The dialog renders the server error and allows retry.
    } finally {
      pending.current = false
    }
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) {
      onDismissed()
      if (action === "archive" && change.isSuccess) {
        client.setQueryData<Space[]>(keys.spaces, current => current?.filter(item => item.id !== space.id))
        void client.invalidateQueries({ queryKey: keys.spaces })
      }
    } }} title={archiveBlocked ? `${space?.name} still has displays` : action === "archive" ? `Archive ${space.name}?` : actionLabel[action]}
    description={archiveBlocked ? (blocker ? `Retire ${blocker.name} before archiving this Space.` : "Retire its active displays before archiving this Space.") :
      action === "archive" ? "Archiving removes this Space from Studio and its Editors lose access to it." :
      action === "create" ? "Use a Space to group displays and the Editors who edit them." : "The new name appears wherever this Space is listed."}
    initialFocus={action === "archive" ? cancel : nameInput} finalFocus={finalFocus}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>
        {archiveBlocked ? "Close" : "Cancel"}
      </Button>
      {archiveBlocked ? <Button variant="jade" className="h-auto min-h-9 min-w-0 shrink whitespace-normal py-1.5 text-start sm:h-auto sm:min-h-8"
        onClick={() => onDone(blocker ? `/displays/${blocker.id}` : `/displays?space=${spaceId}`)}>
        <span className="min-w-0 wrap-anywhere">{blocker ? `Open ${blocker.name}` : "View displays"}</span>
        <StudioIcon icon={ArrowRight02Icon} />
      </Button> : <Button type="submit" form={formId} variant={action === "archive" ? "destructive-outline" : "jade"}
        loading={change.isPending}>{action === "create" ? "Create Space" : action === "rename" ? "Save name" : "Archive Space"}</Button>}
    </>}>
    {!archiveBlocked && <form id={formId} className="grid gap-4" onSubmit={event => void submit(event)} noValidate>
      {action !== "archive" && <Field invalid={submitted && !valid}>
        <FieldLabel>Space name</FieldLabel>
        <Input ref={nameInput} value={name} onChange={event => { setName(event.target.value); change.reset() }}
          maxLength={120} disabled={change.isPending} required />
        {submitted && !valid && <FieldError match>Enter a valid Space name.</FieldError>}
      </Field>}
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </form>}
  </ResponsiveOverlay>
}
