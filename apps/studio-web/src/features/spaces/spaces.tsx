import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, House, Plus, TvMinimal } from "lucide-react"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { studioApi, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useSpaces } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { ActionMenu } from "@/components/haku/action-menu"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MenuItem, MenuSeparator } from "@/components/ui/menu"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { useIsOwner } from "@/session/session"
import { useMediaQuery } from "@/shell/use-media-query"
import { SharedResources } from "./shared-resources"
import { SpaceMembers } from "./space-members"

export function Spaces() {
  const spaces = useSpaces()
  const owner = useIsOwner()
  const active = spaces.data?.filter(space => !space.archived).sort((a, b) => a.name.localeCompare(b.name)) ?? []
  return <LiveShell title="Spaces" section="spaces">
    <PageHeader title="Spaces" description="Manage which displays and resources belong together.">
      {owner && <div className="mt-4"><ManageSpace /></div>}
    </PageHeader>
    {spaces.isPending ? <p role="status" className="px-4 sm:px-6 lg:px-10">Loading Spaces…</p> :
      spaces.isError ? <EmptyState icon={<House />} title="Couldn’t load Spaces" description={problemMessage(spaces.error)}
        action={<Button variant="outline" onClick={() => void spaces.refetch()}>Try again</Button>} /> :
      active.length ? <ul aria-label="Spaces" className="divide-y border-y border-haku-divider-subtle">
        {active.map(space => <li key={space.id}>
          <Link to={`/spaces/${space.id}`} className="flex min-h-14 items-center gap-3 px-4 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] sm:px-6 lg:px-10">
            <House aria-hidden className="size-4 shrink-0 text-haku-secondary" />
            <span className="min-w-0 flex-1 wrap-anywhere font-medium">{space.name}</span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-haku-secondary" />
          </Link>
        </li>)}
      </ul> : <EmptyState icon={<House />} title="No Spaces available" description="Ask the Owner to add you to a Space." />}
  </LiveShell>
}

export function SpaceDetail() {
  const { spaceId = "" } = useParams()
  return <SpaceDetailContent key={spaceId} id={spaceId} />
}

function SpaceDetailContent({ id }: { id: string }) {
  const spaces = useSpaces()
  const owner = useIsOwner()
  const [params, setParams] = useSearchParams()
  const space = spaces.data?.find(item => item.id === id && !item.archived)
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = Boolean(space)
  const requested = params.get("tab")
  const tab = requested === "resources" || (requested === "members" && owner) ? requested : "displays"
  useEffect(() => { if (ready) heading.current?.focus() }, [ready])

  if (!space) return <LiveShell title="Space" section="spaces" detail>
    {spaces.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading Space…</p> :
      spaces.isError ? <EmptyState icon={<House />} title="Couldn’t load this Space" description={problemMessage(spaces.error)}
        action={<Button variant="outline" onClick={() => void spaces.refetch()}>Try again</Button>} /> :
      <EmptyState icon={<House />} title="Space unavailable" description="Choose a Space you have access to."
        action={<Button variant="outline" render={<Link to="/spaces" />}>Back to Spaces</Button>} />}
  </LiveShell>

  return <LiveShell title={space.name} section="spaces" detail>
    <header className="px-4 pt-4 pb-4 sm:px-6 lg:px-10 lg:pt-7">
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-haku-secondary lg:hidden">
        <Link to="/spaces" className="hover:underline">Spaces</Link><span aria-hidden className="ms-2">/</span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 tabIndex={-1} ref={heading} className="min-w-0 wrap-anywhere text-2xl font-normal outline-none">{space.name}</h1>
        {owner && <ManageSpace space={space} />}
      </div>
    </header>
    <Tabs value={tab} onValueChange={value => setParams(value === "displays" ? {} : { tab: value }, { replace: true })}>
      <div className="mx-4 border-b border-haku-divider-subtle sm:mx-6 lg:mx-10">
        <TabsList variant="underline" aria-label="Space details">
          <TabsTab value="displays">Displays</TabsTab>
          {owner && <TabsTab value="members">Members</TabsTab>}
          <TabsTab value="resources">Shared resources</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="displays"><SpaceDisplays id={space.id} /></TabsPanel>
      {owner && <TabsPanel value="members"><SpaceMembers space={space} /></TabsPanel>}
      <TabsPanel value="resources"><SharedResources space={space} owner={owner} /></TabsPanel>
    </Tabs>
  </LiveShell>
}

function SpaceDisplays({ id }: { id: string }) {
  const displays = useQuery({ queryKey: keys.displays(id), queryFn: ({ signal }) => studioApi.displays(id, signal) })
  const active = displays.data?.filter(display => !display.archived) ?? []
  if (displays.isPending) return <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading displays…</p>
  if (displays.isError) return <EmptyState icon={<TvMinimal />} title="Couldn’t load displays" description={problemMessage(displays.error)}
    action={<Button variant="outline" onClick={() => void displays.refetch()}>Try again</Button>} />
  if (!active.length) return <EmptyState icon={<TvMinimal />} title="No displays in this Space"
    description="The Owner chooses a Space when creating a display." action={
    <Button variant="outline" render={<Link to={`/displays?space=${id}`} />}>Go to Displays</Button>} />
  return <ul aria-label="Displays in this Space" className="divide-y border-b border-haku-divider-subtle">
    {active.map(display => <li key={display.id}>
      <Link to={`/displays/${display.id}`} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] sm:px-6 lg:px-10">
        <span className="min-w-0 flex-1 wrap-anywhere font-medium">{display.name}</span>
        <span className="text-xs text-haku-secondary">{display.activeRevisionId ? "Published" : "Not published"}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-haku-secondary" />
      </Link>
    </li>)}
  </ul>
}

type SpaceAction = { action: "create"; space?: never } | { action: "rename" | "archive"; space: Space }

const actionLabel = { create: "New Space", rename: "Rename Space", archive: "Archive Space" }

function ManageSpace({ space }: { space?: Space }) {
  const [dialog, setDialog] = useState<SpaceAction | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const destination = useRef<string | null>(null)
  const navigate = useNavigate()

  function show(next: SpaceAction) {
    destination.current = null
    setDialog(next)
    setOpen(true)
  }

  return <>
    {space ? <ActionMenu label="Space actions" triggerRef={trigger}>
      <MenuItem closeOnClick onClick={() => show({ action: "rename", space })}>Rename Space</MenuItem>
      <MenuSeparator />
      <MenuItem closeOnClick variant="destructive" onClick={() => show({ action: "archive", space })}>Archive Space</MenuItem>
    </ActionMenu> : <Button ref={trigger} variant="jade" onClick={() => show({ action: "create" })}>
      <Plus aria-hidden />New Space
    </Button>}
    {dialog && <SpaceDialog {...dialog} open={open} setOpen={setOpen}
      onDone={path => { destination.current = path; setOpen(false) }}
      onDismissed={() => {
        setDialog(null)
        if (destination.current) navigate(destination.current)
      }}
      finalFocus={() => destination.current ? false : trigger.current} />}
  </>
}

function SpaceDialog(props: SpaceAction & {
  open: boolean
  setOpen: (open: boolean) => void
  onDone: (path: string | null) => void
  onDismissed: () => void
  finalFocus: () => HTMLButtonElement | false | null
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
    } }} title={action === "archive" ? `Archive ${space.name}?` : actionLabel[action]}
    description={action === "archive" ? "Archiving removes this Space from Studio and stops its resource shares." :
      action === "create" ? "Use a Space to group displays and shared resources." : "The new name appears wherever this Space is listed."}
    initialFocus={action === "archive" ? cancel : nameInput} finalFocus={finalFocus}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button type="submit" form={formId} variant={action === "archive" ? "destructive-outline" : "jade"}
        loading={change.isPending}>{action === "create" ? "Create Space" : action === "rename" ? "Save name" : "Archive Space"}</Button>
    </>}>
    <form id={formId} className="grid gap-4" onSubmit={event => void submit(event)} noValidate>
      {action !== "archive" && <Field invalid={submitted && !valid}>
        <FieldLabel>Space name</FieldLabel>
        <Input ref={nameInput} value={name} onChange={event => { setName(event.target.value); change.reset() }}
          maxLength={120} disabled={change.isPending} required />
        {submitted && !valid && <FieldError match>Enter a valid Space name.</FieldError>}
      </Field>}
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </form>
  </ResponsiveOverlay>
}
