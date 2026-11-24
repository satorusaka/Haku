import { useParams, useSearchParams } from "react-router"
import { navGroups, visibleNav } from "@/shell/nav"
import { AppShell } from "@/shell/app-shell"
import { DisplaysPreview } from "./displays-preview"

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
    {current?.id === "displays" ? <DisplaysPreview isOwner={!editor} /> :
      <h1 className="px-4 pt-2 text-2xl font-normal sm:px-6 sm:pt-4 lg:px-10 lg:pt-7">{title}</h1>}
  </AppShell>
}
