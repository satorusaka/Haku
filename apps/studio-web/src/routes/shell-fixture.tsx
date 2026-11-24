import { useParams, useSearchParams } from "react-router"
import { navGroups, visibleNav } from "@/shell/nav"
import { AppShell } from "@/shell/app-shell"
import { Button } from "@/components/ui/button"

const rooms = ["Kitchen panel", "Hallway clock", "Bedroom", "Office portrait"]

export default function ShellFixture() {
  const { destination = "displays" } = useParams()
  const [query] = useSearchParams()
  const editor = query.get("role") === "editor"
  const groups = navGroups.map(group => ({
    ...group, items: group.items.map(item => ({ ...item, to: "/__shell" + item.to + (editor ? "?role=editor" : "") })),
  }))
  const role = editor ? "editor" : "owner"
  const current = visibleNav(groups, role, true).flatMap(group => group.items).find(item => item.id === destination)
  const title = current?.label ?? "Unavailable"
  return <AppShell groups={groups} role={role} preview active={current?.id} title={title} workspace="Home lab" counts={{ displays: 4 }} status="online" account={editor ? "ED" : "KA"} showNotifications>
    <div className="px-4 pt-2 sm:px-6 sm:pt-4 lg:px-10 lg:pt-8">
      <h1 className="text-2xl font-medium">{title}</h1>
      {current?.id === "displays" && <>
        <p className="mt-2 text-sm text-muted-foreground">Screens you pair with Haku. Each display belongs to one Space.</p>
        <div className="my-5 flex items-center justify-between"><span className="text-sm text-muted-foreground">All spaces</span><Button variant="jade" disabled>New display</Button></div>
      </>}
    </div>
    {current?.id === "displays" && <ul className="border-t">{rooms.map(room => <li key={room} className="flex h-16 items-center justify-between border-b px-4 text-sm sm:h-14 sm:px-6 lg:px-10">{room}<span className="text-xs text-muted-foreground">Paired</span></li>)}</ul>}
  </AppShell>
}
