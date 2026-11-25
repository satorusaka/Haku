import { useQuery } from "@tanstack/react-query"
import { ChevronRight, House, TvMinimal } from "lucide-react"
import { useEffect, useRef } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useSpaces } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { useIsOwner } from "@/session/session"
import { ManageSpace } from "./space-actions"
import { SharedResources } from "./shared-resources"
import { SpaceMembers } from "./space-members"

export { Spaces } from "./spaces-index"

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
