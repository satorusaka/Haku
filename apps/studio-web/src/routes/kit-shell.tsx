import { useState } from "react"
import { useSearchParams } from "react-router"
import { Add01Icon, QrCodeIcon } from "@hugeicons/core-free-icons"

import { OwnerAction } from "@/components/haku/owner-only"
import { PageHeader } from "@/components/haku/page-header"
import { Toolbar } from "@/components/haku/toolbar"
import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import { SessionProvider, type Role } from "@/session/session"
import { AppShell } from "@/shell/app-shell"

const fixtureAccounts = {
  owner: { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner" as Role },
  editor: { id: "00000000-0000-4000-8000-00000000000b", username: "mika", role: "editor" as Role },
}

/** /__kit/shell?role=owner|editor&layout=sidebar|editor&preview=0|1: the Studio shell with fixture data. */
export default function KitShell() {
  const [params] = useSearchParams()
  const role = params.get("role") === "editor" ? "editor" : "owner"
  const layout = params.get("layout") === "editor" ? "editor" : "sidebar"
  const preview = params.get("preview") !== "0"
  const [query, setQuery] = useState("")

  return (
    <SessionProvider value={{ account: fixtureAccounts[role], signOut: () => {} }}>
      <AppShell
        layout={layout}
        preview={preview}
        serverStatus="online"
        counts={{ displays: 4 }}
        activeNav="displays"
        crumbs={layout === "editor" ? [{ label: "Displays", to: "/displays" }, { label: "Kitchen panel" }] : [{ label: "Haku" }, { label: "Displays" }]}
      >
        <div className="grid gap-6">
          <PageHeader
            title="Displays"
            description="Screens you pair with Haku. Each display belongs to one Space."
            learnMoreHref="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md"
          />
          <Toolbar
            search={{ value: query, onChange: setQuery, placeholder: "Search displays", label: "Search displays" }}
            onRefresh={() => {}}
            primary={
              <OwnerAction action="create displays">
                <Button>
                  <Icon icon={Add01Icon} />
                  New display
                </Button>
              </OwnerAction>
            }
          />
          <div className="flex flex-wrap gap-2">
            <OwnerAction action="pair displays">
              <Button variant="secondary">
                <Icon icon={QrCodeIcon} />
                Pair display
              </Button>
            </OwnerAction>
          </div>
        </div>
      </AppShell>
    </SessionProvider>
  )
}
