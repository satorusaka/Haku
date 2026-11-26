import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query"
import { Link01Icon as LinkIcon, LinkOffIcon, Search01Icon as SearchIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { studioApi, type IntegrationResource, type Space, type SpaceResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { integrationKeys, resourcesQuery, useIntegrations } from "@/features/integrations/data"
import { ResourceStatus } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import type { useSpaceResources } from "./space-detail-data"
import { spaceDate, SpaceRoster, SpaceRowAction } from "./space-roster"

type PickedResource = IntegrationResource & { integrationName: string }
type SharingAction = { kind: "share" } | { kind: "unshare"; resource: SpaceResource }

const widgetUsage = (count?: number) => count === undefined ? "—" : count === 0 ? "Not used" : `${count} ${count === 1 ? "widget" : "widgets"}`
const resourceCount = (count: number) => `${count} ${count === 1 ? "resource" : "resources"}`

export function SharedResources({ space, owner, query }: {
  space: Space; owner: boolean; query: ReturnType<typeof useSpaceResources>
}) {
  const [action, setAction] = useState<SharingAction | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const share = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const removed = useRef(false)
  const resources = query.data ?? []

  function show(next: SharingAction, button: HTMLButtonElement | null) {
    trigger.current = button
    removed.current = false
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  return <>
    <SpaceRoster label="Shared resources" primaryLabel="Resource" searchLabel="Search resources" refreshLabel="Refresh resources"
      refreshing={query.isFetching} onRefresh={() => void query.refetch()}
      items={(query.isSuccess ? resources : []).map(resource => ({
        ...resource, name: resource.label,
        searchText: [resource.label, resource.integrationName, ...resource.capabilities].filter(Boolean).join(" "),
      }))}
      action={owner && <Button ref={share} variant="jade" className="ms-auto" disabled={!query.isSuccess}
        onClick={event => show({ kind: "share" }, event.currentTarget)}><StudioIcon icon={LinkIcon} />Share resources</Button>}
      renderName={resource => <>
        <p className="font-medium">{resource.label}</p>
        <p className="text-xs text-haku-secondary">{resource.capabilities.join(", ")}</p>
      </>}
      columns={[
        { label: "Integration", width: "w-[20%] lg:w-[16%]", render: resource => resource.integrationName ?? "—" },
        { label: "Shared", width: "w-[16%] lg:w-[14%]", render: resource => spaceDate(resource.sharedAt) },
        { label: "Used by", width: "w-[14%]", render: resource => widgetUsage(resource.publishedWidgetCount) },
      ]}
      renderStatus={resource => <ResourceStatus availability={resource.availability} />}
      renderActions={owner ? resource => <SpaceRowAction name={resource.label} label="Stop sharing" icon={LinkOffIcon}
        onSelect={button => show({ kind: "unshare", resource }, button)} /> : undefined}>
      <p role="status" className={notice ? "px-4 pb-3 text-sm text-haku-secondary sm:px-6 lg:px-10" : "sr-only"}>{notice}</p>
      {query.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading shared resources…</p> :
        query.isError ? <EmptyState icon={<StudioIcon icon={LinkIcon} />} title="Couldn’t load shared resources" description={problemMessage(query.error)}
          action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
          !resources.length && <EmptyState icon={<StudioIcon icon={LinkIcon} />} title="No shared resources" description="Shared resources will appear here." />}
    </SpaceRoster>
    {action && <SharingDialog space={space} action={action} resourceIds={new Set(resources.map(resource => resource.id))}
      open={open} setOpen={setOpen} onDismissed={() => setAction(null)}
      onDone={message => { removed.current = action.kind === "unshare"; setNotice(message); setOpen(false) }}
      finalFocus={() => removed.current || !trigger.current?.getClientRects().length ? share.current : trigger.current} />}
  </>
}

function SharingDialog({ space, action, resourceIds, open, setOpen, onDismissed, onDone, finalFocus }: {
  space: Space
  action: SharingAction
  resourceIds: Set<string>
  open: boolean
  setOpen: (open: boolean) => void
  onDismissed: () => void
  onDone: (message: string) => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const pending = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<PickedResource[]>([])
  const [failedShare, setFailedShare] = useState("")
  const key = integrationKeys.spaceResources(space.id)
  const change = useMutation({
    mutationFn: async () => {
      if (action.kind === "unshare") {
        await studioApi.unshareSpaceResource(space.id, action.resource.id)
        return { shared: [], failures: [] }
      }
      const shared: PickedResource[] = []
      const failures: { resource: PickedResource; error: unknown }[] = []
      for (const resource of selection) {
        try {
          await studioApi.shareSpaceResource(space.id, resource.id)
          shared.push(resource)
        } catch (error) {
          failures.push({ resource, error })
        }
      }
      return { shared, failures }
    },
    onSuccess: async ({ shared, failures }) => {
      if (action.kind === "unshare" || shared.length) {
        await client.cancelQueries({ queryKey: key, exact: true })
        client.setQueryData<SpaceResource[]>(key, current => {
          if (action.kind === "unshare") return current?.filter(resource => resource.id !== action.resource.id)
          const existing = current ?? []
          const existingIds = new Set(existing.map(resource => resource.id))
          return [...existing, ...shared.filter(resource => !existingIds.has(resource.id))]
        })
        void client.invalidateQueries({ queryKey: key, exact: true })
      }
      if (action.kind === "unshare") onDone(`Stopped sharing ${action.resource.label}.`)
      else if (!failures.length) onDone(shared.length === 1 ? `Shared ${shared[0]!.label}.` : `Shared ${resourceCount(shared.length)}.`)
      else {
        setSelection(failures.map(({ resource }) => resource))
        const sharedMessage = shared.length ? `Shared ${resourceCount(shared.length)}. ` : ""
        setFailedShare(`${sharedMessage}Couldn’t share ${resourceCount(failures.length)}. ${problemMessage(failures[0]?.error)}`)
      }
    },
    onSettled: () => { pending.current = false },
  })

  function submit() {
    if (pending.current || (action.kind === "share" && !selection.length)) return
    pending.current = true
    setFailedShare("")
    change.mutate()
  }

  const sharing = action.kind === "share"
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    initialFocus={sharing ? undefined : cancel}
    title={sharing ? `Share resources with ${space.name}` : `Stop sharing ${action.resource.label} with ${space.name}?`}
    description={sharing
      ? `Displays in ${space.name} can use these resources right away. Anyone at a paired display can use published controls where the integration allows device control.`
      : `Displays in ${space.name} lose this resource’s values and device controls immediately. Commands that haven’t been sent are cancelled.`}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button variant={sharing ? "jade" : "destructive-outline"} loading={change.isPending}
        disabled={sharing && !selection.length} onClick={submit}>
        {sharing ? selection.length ? `Share ${resourceCount(selection.length)}` : "Share resources" : "Stop sharing"}
      </Button>
    </>}>
    {sharing && <ResourcePicker resourceIds={resourceIds} busy={change.isPending} selected={selection}
      onChange={(resource, checked) => setSelection(current =>
        checked ? [...current.filter(item => item.id !== resource.id), resource] : current.filter(item => item.id !== resource.id))} />}
    {(change.isError || failedShare) && <Alert variant="error" className="mt-3">{failedShare || problemMessage(change.error)}</Alert>}
  </ResponsiveOverlay>
}

function ResourcePicker({ resourceIds, busy, selected, onChange }: {
  resourceIds: Set<string>
  busy: boolean
  selected: PickedResource[]
  onChange: (resource: PickedResource, checked: boolean) => void
}) {
  const integrations = useIntegrations()
  const [search, setSearch] = useState("")
  const providers = integrations.data ?? []
  const catalogs = useQueries({ queries: providers.map(provider => resourcesQuery(provider.id)) })
  const pending = integrations.isPending || catalogs.some(catalog => catalog.isPending)
  const failed = integrations.isError || catalogs.some(catalog => catalog.isError)
  const term = search.trim().toLocaleLowerCase()
  const available = catalogs.flatMap((catalog, index) => (catalog.data ?? [])
    .filter(resource => resource.availability !== "retired" && !resourceIds.has(resource.id))
    .map(resource => ({ ...resource, integrationName: providers[index]!.name })))
  const visible = available.filter(resource =>
    `${resource.label} ${resource.integrationName} ${resource.capabilities.join(" ")}`.toLocaleLowerCase().includes(term))
    .sort((a, b) => a.label.localeCompare(b.label))
  const selectedIds = new Set(selected.map(resource => resource.id))

  return <div className="grid gap-3">
    <div className="relative">
      <Input type="search" aria-label="Search resources to share" placeholder="Search resources" value={search}
        onChange={event => setSearch(event.target.value)} className="[&_input]:ps-8" />
      <StudioIcon icon={SearchIcon} className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-haku-secondary" aria-hidden />
    </div>
    {pending && <p role="status">Loading integration resources…</p>}
    {failed && <Alert variant="error">
      <p>Some integration resources couldn’t load.</p>
      <Button variant="outline" size="sm" onClick={() => {
        void integrations.refetch()
        catalogs.forEach(catalog => { if (catalog.isError) void catalog.refetch() })
      }}><StudioIcon icon={ReloadIcon} />Retry resource search</Button>
    </Alert>}
    {visible.length > 0 && <ul aria-label="Resources to share" className="max-h-64 divide-y overflow-auto border-y border-haku-divider-subtle">
      {visible.map(resource => <li key={resource.id}>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 px-1 py-2 text-sm">
          <Checkbox checked={selectedIds.has(resource.id)} disabled={busy} onCheckedChange={checked => onChange(resource, checked)} />
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="block font-medium">{resource.label}</span>
            <span className="block text-xs text-haku-secondary">{resource.integrationName}</span>
          </span>
          <ResourceStatus availability={resource.availability} />
        </label>
      </li>)}
    </ul>}
    {!pending && !failed && !visible.length && <p className="text-sm text-haku-secondary">
      {available.length ? "No resources match your search." : "No unshared resources are available."}
    </p>}
  </div>
}
