import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link2, Plus } from "lucide-react"
import { useRef, useState } from "react"
import { studioApi, type IntegrationResource, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { integrationKeys, resourcesQuery, useIntegrations } from "@/features/integrations/data"
import { ResourceStatus } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"

type SharingAction = { kind: "share" } | { kind: "unshare"; resource: IntegrationResource }

export function SharedResources({ space, owner }: { space: Space; owner: boolean }) {
  const query = useQuery({
    queryKey: integrationKeys.spaceResources(space.id),
    queryFn: ({ signal }) => studioApi.spaceResources(space.id, signal),
  })
  const [action, setAction] = useState<SharingAction | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const share = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const removed = useRef(false)
  const resources = [...(query.data ?? [])].sort((a, b) => a.label.localeCompare(b.label))

  function show(next: SharingAction, button: HTMLButtonElement) {
    trigger.current = button
    removed.current = false
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  return <>
    {owner && <div className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-6 lg:px-10">
      <Button ref={share} variant="jade" disabled={!query.isSuccess}
        onClick={event => show({ kind: "share" }, event.currentTarget)}><Plus aria-hidden />Share resources</Button>
      <p role="status" className={notice ? "text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
    </div>}
    {query.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading shared resources…</p> :
      query.isError ? <EmptyState icon={<Link2 />} title="Couldn’t load shared resources" description={problemMessage(query.error)}
        action={<Button variant="outline" onClick={() => void query.refetch()}>Try again</Button>} /> :
      resources.length ? <ul aria-label="Shared resources" className="divide-y border-y border-haku-divider-subtle">
        {resources.map(resource => <li key={resource.id} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2 text-sm sm:px-6 lg:px-10">
          <div className="min-w-32 flex-1">
            <p className="wrap-anywhere font-medium">{resource.label}</p>
            <p className="wrap-anywhere text-xs text-haku-secondary">{resource.capabilities.join(", ")}</p>
          </div>
          <ResourceStatus availability={resource.availability} />
          {owner && <Button size="sm" variant="destructive-outline" aria-label={`Stop sharing ${resource.label}`}
            onClick={event => show({ kind: "unshare", resource }, event.currentTarget)}>Stop sharing</Button>}
        </li>)}
      </ul> : <EmptyState icon={<Link2 />} title="No shared resources" description="Shared resources will appear here." />}
    {action && <SharingDialog space={space} action={action} resourceIds={new Set(resources.map(resource => resource.id))}
      open={open} setOpen={setOpen} onDismissed={() => setAction(null)}
      onDone={label => {
        removed.current = action.kind === "unshare"
        setNotice(removed.current ? `Stopped sharing ${label}.` : `Shared ${label}.`)
        setOpen(false)
      }}
      finalFocus={() => removed.current ? share.current : trigger.current} />}
  </>
}

function SharingDialog({ space, action, resourceIds, open, setOpen, onDismissed, onDone, finalFocus }: {
  space: Space
  action: SharingAction
  resourceIds: Set<string>
  open: boolean
  setOpen: (open: boolean) => void
  onDismissed: () => void
  onDone: (label: string) => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const pending = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const change = useMutation({
    mutationFn: (resource: IntegrationResource) => action.kind === "share"
      ? studioApi.shareSpaceResource(space.id, resource.id) : studioApi.unshareSpaceResource(space.id, resource.id),
    onSuccess: async (_, resource) => {
      await client.cancelQueries({ queryKey: integrationKeys.spaceResources(space.id) })
      client.setQueryData<IntegrationResource[]>(integrationKeys.spaceResources(space.id), current =>
        action.kind === "share" ? [...(current ?? []).filter(item => item.id !== resource.id), resource] : current?.filter(item => item.id !== resource.id))
      void client.invalidateQueries({ queryKey: integrationKeys.spaceResources(space.id) })
      onDone(resource.label)
    },
    onSettled: () => { pending.current = false },
  })

  function submit(resource: IntegrationResource) {
    if (pending.current) return
    pending.current = true
    change.mutate(resource)
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    initialFocus={action.kind === "unshare" ? cancel : undefined}
    title={action.kind === "share" ? "Share resources" : `Stop sharing ${action.resource.label}?`}
    description={action.kind === "share" ? `Choose a resource to share with ${space.name}.` :
      `Displays in ${space.name} lose this resource’s values and device controls immediately.`}
    footer={<>
      <Button ref={cancel} variant="outline" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      {action.kind === "unshare" && <Button variant="destructive-outline" loading={change.isPending}
        onClick={() => submit(action.resource)}>Stop sharing</Button>}
    </>}>
    {action.kind === "share" && <ResourcePicker resourceIds={resourceIds} busy={change.isPending}
      sharingId={change.isPending ? change.variables?.id : undefined} onShare={submit} />}
    {change.isError && <Alert variant="error" className="mt-3">{problemMessage(change.error)}</Alert>}
  </ResponsiveOverlay>
}

function ResourcePicker({ resourceIds, busy, sharingId, onShare }: {
  resourceIds: Set<string>
  busy: boolean
  sharingId?: string
  onShare: (resource: IntegrationResource) => void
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
    .map(resource => ({ resource, provider: providers[index]!.name })))
  const visible = available.filter(({ resource, provider }) =>
    `${resource.label} ${provider} ${resource.capabilities.join(" ")}`.toLocaleLowerCase().includes(term))
    .sort((a, b) => a.resource.label.localeCompare(b.resource.label))

  return <div className="grid gap-3">
    <Input type="search" aria-label="Search resources to share" placeholder="Search resources" value={search}
      onChange={event => setSearch(event.target.value)} />
    {pending && <p role="status">Loading integration resources…</p>}
    {failed && <Alert variant="error">
      <p>Some integration resources couldn’t load.</p>
      <Button variant="outline" size="sm" onClick={() => {
        void integrations.refetch()
        catalogs.forEach(catalog => { if (catalog.isError) void catalog.refetch() })
      }}>Retry resource search</Button>
    </Alert>}
    {visible.length > 0 && <ul aria-label="Resources to share" className="divide-y border-y border-haku-divider-subtle">
      {visible.map(({ resource, provider }) => <li key={resource.id} className="flex min-h-12 items-center gap-3 py-2 text-sm">
        <div className="min-w-0 flex-1">
          <p className="wrap-anywhere font-medium">{resource.label}</p>
          <p className="wrap-anywhere text-xs text-haku-secondary">{provider}</p>
        </div>
        <Button variant="outline" size="sm" aria-label={`Share ${resource.label} from ${provider}`}
          disabled={busy} loading={sharingId === resource.id} onClick={() => onShare(resource)}>Share</Button>
      </li>)}
    </ul>}
    {!pending && !failed && !visible.length && <p className="text-sm text-haku-secondary">
      {available.length ? "No resources match your search." : "No unshared resources are available."}
    </p>}
  </div>
}
