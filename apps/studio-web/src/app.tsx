import { lazy, Suspense } from "react"
import { Route, Routes } from "react-router"

import { AppShell } from "@/shell/app-shell"
import { LayoutDashboard } from "lucide-react"
import { NotFound } from "@/routes/not-found"

// The kit ships only in dev builds, or when using the visual test mode for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.MODE === "visual"
const Kit = kitEnabled ? lazy(() => import("@/routes/kit")) : null

const ShellFixture = kitEnabled ? lazy(() => import("@/routes/shell-fixture")) : null
const studioNav = [{ id: "workspace", label: "Workspace", items: [
  { id: "studio", label: "Studio", icon: LayoutDashboard, to: "/", available: true, ownerOnly: false },
] }]

export function App() {
  return (
    <Routes>
      {Kit ? (
        <Route
          path="/__kit"
          element={
            <Suspense fallback={null}>
              <Kit />
            </Suspense>
          }
        />
      ) : null}
      {ShellFixture && <Route path="/__shell/:destination?/:displayId?" element={<Suspense fallback={null}><ShellFixture /></Suspense>} />}
      <Route path="/" element={<AppShell groups={studioNav} active="studio" title="Studio"><NotFound embedded /></AppShell>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
