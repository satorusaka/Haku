import { NotificationTray } from "@/features/notifications/notification-tray"
import { Tv02Icon as DisplayIcon, ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { EmptyState } from "@/components/haku/empty-state"
import { Button } from "@/components/ui/button"
import { AppShell } from "@/shell/app-shell"
import { navGroups, visibleNav } from "@/shell/nav"
import { DisplayOverview } from "./display-overview"
import { newFixtureDisplay, sampleDisplays } from "./displays-fixture-data"
import { DisplaysPreview, type DisplaysView } from "./displays-preview"
import { allSpaces } from "./displays-toolbar"

export default function ShellFixture() {
  const { destination = "displays", displayId } = useParams()
  const [query] = useSearchParams()
  const editor = query.get("role") === "editor"
  const empty = query.get("empty") === "1"
  return <ShellFixtureContent key={String(empty)} destination={destination} displayId={displayId} editor={editor} empty={empty} />
}

function ShellFixtureContent({ destination, displayId, editor, empty }: {
  destination: string
  displayId?: string
  editor: boolean
  empty: boolean
}) {
  const [displays, setDisplays] = useState(() => empty ? [] : sampleDisplays)
  const [displaysView, setDisplaysView] = useState<DisplaysView>({ space: allSpaces, search: "", sort: "none" })
  const nextDisplay = useRef(0)
  const search = new URLSearchParams()
  if (editor) search.set("role", "editor")
  if (empty) search.set("empty", "1")
  const suffix = search.size ? `?${search}` : ""
  const displaysPath = `/__shell/displays${suffix}`
  const groups = navGroups.map(group => ({
    ...group, items: group.items.map(item => ({ ...item, to: `/__shell${item.to}${suffix}` })),
  }))
  const role = editor ? "editor" : "owner"
  const current = visibleNav(groups, role, true).flatMap(group => group.items).find(item => item.id === destination)
  const selected = current?.id === "displays" && displayId
    ? displays.find(display => display.id === displayId)
    : undefined
  const title = selected?.name ?? current?.label ?? "Unavailable"

  function createDisplay(name: string, space: string) {
    const display = newFixtureDisplay(name, space === allSpaces ? "Home" : space, nextDisplay.current++)
    setDisplays(current => [...current, display])
    return display
  }

  function revokePairing(id: string) {
    setDisplays(current => current.map(display => display.id === id && display.paired ? {
      ...display,
      online: false,
      paired: false,
      pairedSince: undefined,
      activity: [{ label: "Browser pairing revoked", date: "Just now", tone: "neutral" }, ...(display.activity ?? [])],
    } : display))
  }

  return <AppShell groups={groups} role={role} preview active={current?.id} title={title} workspace="Home lab"
    parentCrumb={displayId && current?.id === "displays" ? { label: "Displays", to: displaysPath } : undefined}
    counts={displays.length ? { displays: displays.length } : undefined} account={{ username: editor ? "mika" : "kai", role }} tray={<NotificationTray items={[]} />}>
    {selected ? <DisplayOverview key={selected.id} display={selected} isOwner={!editor} displaysPath={displaysPath}
      onRevoke={() => revokePairing(selected.id)} /> :
      current?.id === "displays" && displayId ? <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="Display unavailable"
        description="This display is unavailable in the current fixture."
        action={<Button variant="outline" render={<Link to={displaysPath} />}>Back to Displays<StudioIcon icon={ArrowLeft02Icon} /></Button>} /> :
      current?.id === "displays" ? <DisplaysPreview isOwner={!editor} displays={displays} createDisplay={createDisplay}
        view={displaysView} onViewChange={setDisplaysView} detailPath={id => `/__shell/displays/${encodeURIComponent(id)}${suffix}`} /> :
      <h1 className="px-4 pt-2 text-2xl font-normal sm:px-6 sm:pt-4 lg:px-10 lg:pt-7">{title}</h1>}
  </AppShell>
}
