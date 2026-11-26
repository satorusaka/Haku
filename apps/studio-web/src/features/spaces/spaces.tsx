import { Home01Icon as HomeIcon, ReloadIcon, ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useRef } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import type { Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useSpaces } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { useIsOwner } from "@/session/session"
import { ManageSpace } from "./space-actions"
import { SharedResources } from "./shared-resources"
import { useSpaceDisplays, useSpaceMembers, useSpaceResources } from "./space-detail-data"
import { SpaceDisplays } from "./space-displays"
import { SpaceMembers } from "./space-members"

export { Spaces } from "./spaces-index"

export function SpaceDetail() {
  const { spaceId = "" } = useParams()
  return <SpaceDetailContent key={spaceId} id={spaceId} />
}

function SpaceDetailContent({ id }: { id: string }) {
  const spaces = useSpaces()
  const space = spaces.data?.find(item => item.id === id && !item.archived)

  if (!space) return <LiveShell title="Space" section="spaces" detail>
    {spaces.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading Space…</p> :
      spaces.isError ? <EmptyState icon={<StudioIcon icon={HomeIcon} />} title="Couldn’t load this Space" description={problemMessage(spaces.error)}
        action={<Button variant="outline" onClick={() => void spaces.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
      <EmptyState icon={<StudioIcon icon={HomeIcon} />} title="Space unavailable" description="Choose a Space you have access to."
        action={<Button variant="outline" render={<Link to="/spaces" />}>Back to Spaces<StudioIcon icon={ArrowLeft02Icon} /></Button>} />}
  </LiveShell>

  return <PresentSpace space={space} />
}

function PresentSpace({ space }: { space: Space }) {
  const owner = useIsOwner()
  const [params, setParams] = useSearchParams()
  const heading = useRef<HTMLHeadingElement>(null)
  const displays = useSpaceDisplays(space.id)
  const members = useSpaceMembers(space.id, owner)
  const resources = useSpaceResources(space.id)
  const requested = params.get("tab")
  const tab = requested === "resources" || (requested === "members" && owner) ? requested : "displays"
  useEffect(() => { heading.current?.focus() }, [])

  return <LiveShell title={space.name} section="spaces" detail>
    <header className="px-4 pt-4 pb-4 sm:px-6 lg:px-10 lg:pt-7">
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-haku-secondary lg:hidden">
        <Link to="/spaces" className="hover:underline">Spaces</Link><span aria-hidden className="ms-2">/</span>
      </nav>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 tabIndex={-1} ref={heading} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{space.name}</h1>
          <p className="mt-2 text-sm text-haku-secondary">Displays in this Space, who edits them and what they can use.</p>
        </div>
        {owner && <ManageSpace space={space} />}
      </div>
    </header>
    <Tabs className="gap-0" value={tab} onValueChange={value => {
      const next = new URLSearchParams(params)
      if (value === "displays") next.delete("tab")
      else next.set("tab", String(value))
      setParams(next, { replace: true })
    }}>
      <div className="mx-4 border-b border-haku-divider-subtle sm:mx-6 lg:mx-10">
        <TabsList variant="underline" size="sm" aria-label="Space details" className="max-w-full justify-start overflow-x-auto">
          <TabsTab value="displays" className="text-xs sm:text-sm">{tabLabel("Displays", displays.data?.length)}</TabsTab>
          {owner && <TabsTab value="members" className="text-xs sm:text-sm">{tabLabel("Members",
            members.accounts.isSuccess && members.memberships.isSuccess ? members.active.length : undefined)}</TabsTab>}
          <TabsTab value="resources" className="text-xs sm:text-sm">{tabLabel("Shared resources", resources.data?.length)}</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="displays"><SpaceDisplays space={space} owner={owner} displays={displays} /></TabsPanel>
      {owner && <TabsPanel value="members"><SpaceMembers space={space} roster={members} /></TabsPanel>}
      <TabsPanel value="resources"><SharedResources space={space} owner={owner} query={resources} /></TabsPanel>
    </Tabs>
  </LiveShell>
}

function tabLabel(label: string, count: number | undefined) {
  return count === undefined ? label : `${label} · ${count}`
}
