import { Tv02Icon as DisplayIcon, ReloadIcon, ArrowRight02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { Link, useNavigate } from "react-router"
import type { Display, Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { Button } from "@/components/ui/button"
import { DisplayRowActions } from "@/features/displays/display-row-actions"
import { NewDisplayDialog } from "@/features/displays/new-display-dialog"
import { AddDisplayDialog } from "@/features/displays/add-display-dialog"
import { lastSeenLabel } from "@/lib/display-profile"
import { NewDisplayButton } from "@/routes/displays-toolbar"
import { StatusBadge } from "@/shell/status-badge"
import type { useSpaceDisplays } from "./space-detail-data"
import { spaceDate, SpaceRoster } from "./space-roster"

export function SpaceDisplays({ space, owner, displays }: {
  space: Space; owner: boolean; displays: ReturnType<typeof useSpaceDisplays>
}) {
  const [overlay, setOverlay] = useState<"add" | "new" | Display | null>(null)
  const [open, setOpen] = useState(false)
  const createAfter = useRef(false)
  const createButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLButtonElement | null>(null)
  const navigate = useNavigate()
  const active = displays.data ?? []
  const newDisplay = owner && <NewDisplayButton buttonRef={createButton} disabled={false} className="ms-auto"
    onClick={() => { returnFocus.current = createButton.current; setOverlay("add"); setOpen(true) }} />
  const focusTrigger = () => returnFocus.current?.getClientRects().length ? returnFocus.current : createButton.current

  return <>
    <SpaceRoster label="Displays" primaryLabel="Display" items={active} searchLabel="Search displays"
      refreshLabel="Refresh displays" refreshing={displays.isFetching} onRefresh={() => void displays.refetch()} action={newDisplay}
      renderName={display => <Link to={`/displays/${display.id}`} className="font-medium underline-offset-4 hover:underline">{display.name}</Link>}
      columns={[
        { label: "Profile", width: "w-[19%] lg:w-[15%]", render: ({ profile }) => profile
          ? `${profile.widthCssPx} × ${profile.heightCssPx} · ${profile.cols} × ${profile.rows}` : "—" },
        { label: "Published", width: "w-[17%] lg:w-[14%]", render: display => display.activeRevisionId
          ? display.publishedAt ? spaceDate(display.publishedAt) : "Published" : "Unpublished" },
        { label: "Controls", width: "w-[14%] lg:w-[13%]", render: ({ publishedControlCount: count }) =>
          count === undefined ? "—" : count === 0 ? "None" : `${count} published` },
      ]}
      renderStatus={display => display.lastSeenAt ? <div className="text-xs text-haku-secondary" title={lastSeenLabel(display.lastSeenAt)}>
        Seen {spaceDate(display.lastSeenAt)}
      </div> : <StatusBadge tone="neutral">Never seen</StatusBadge>}
      renderActions={display => <DisplayRowActions display={display} isOwner={owner}
        onPair={(item, trigger) => { returnFocus.current = trigger; setOverlay(item); setOpen(true) }} />}>
      {displays.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading displays…</p> :
        displays.isError ? <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="Couldn’t load displays" description={problemMessage(displays.error)}
          action={<Button variant="outline" onClick={() => void displays.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
        !active.length && <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="No displays in this Space"
          description="Displays in this Space will appear here."
          action={<Button variant="outline" render={<Link to={`/displays?space=${space.id}`} />}>Go to Displays<StudioIcon icon={ArrowRight02Icon} /></Button>} />}
    </SpaceRoster>
    {overlay === "new" && <NewDisplayDialog spaces={[space]} defaultSpace={space.id} open={open} onOpenChange={setOpen}
      finalFocus={focusTrigger} onCreated={display => { setOpen(false); navigate(`/displays/${display.id}`) }}
      onDismissed={() => setOverlay(null)} />}
    {overlay && overlay !== "new" && <AddDisplayDialog display={overlay === "add" ? undefined : overlay} spaces={[space]} displays={active}
      defaultSpace={space.id} open={open} onOpenChange={setOpen} finalFocus={focusTrigger}
      onCreateWithoutScreen={() => { createAfter.current = true; setOpen(false) }}
      onDismissed={() => {
        const create = createAfter.current
        createAfter.current = false
        setOverlay(create ? "new" : null)
        if (create) setOpen(true)
      }} />}
  </>
}
