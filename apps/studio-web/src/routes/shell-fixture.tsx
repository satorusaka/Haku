import { useState } from "react"
import { useParams, useSearchParams } from "react-router"
import { navGroups, visibleNav } from "@/shell/nav"
import { AppShell } from "@/shell/app-shell"
import { sampleDisplays } from "./displays-fixture-data"
import { DisplaysPreview } from "./displays-preview"

export default function ShellFixture() {
  const { destination = "displays" } = useParams()
  const [query] = useSearchParams()
  const editor = query.get("role") === "editor"
  const empty = query.get("empty") === "1"
  return <ShellFixtureContent key={String(empty)} destination={destination} editor={editor} empty={empty} />
}

function ShellFixtureContent({ destination, editor, empty }: { destination: string; editor: boolean; empty: boolean }) {
  const [displays, setDisplays] = useState(() => empty ? [] : sampleDisplays)
  const search = new URLSearchParams()
  if (editor) search.set("role", "editor")
  if (empty) search.set("empty", "1")
  const suffix = search.size ? `?${search}` : ""
  const groups = navGroups.map(group => ({
    ...group, items: group.items.map(item => ({ ...item, to: `/__shell${item.to}${suffix}` })),
  }))
  const role = editor ? "editor" : "owner"
  const current = visibleNav(groups, role, true).flatMap(group => group.items).find(item => item.id === destination)
  const title = current?.label ?? "Unavailable"
  return <AppShell groups={groups} role={role} preview active={current?.id} title={title} workspace="Home lab"
    counts={displays.length ? { displays: displays.length } : undefined} status="online" account={editor ? "ED" : "KA"} showNotifications>
    {current?.id === "displays" ? <DisplaysPreview isOwner={!editor} displays={displays} onDisplayCreated={display => setDisplays(current => [...current, display])} /> :
      <h1 className="px-4 pt-2 text-2xl font-normal sm:px-6 sm:pt-4 lg:px-10 lg:pt-7">{title}</h1>}
  </AppShell>
}
