import { lazy, Suspense } from "react"
import { Route, Routes } from "react-router"

import { NotFound } from "@/routes/not-found"

// The kit ships only in dev builds, or when VITE_HAKU_KIT=1 for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.VITE_HAKU_KIT === "1"
const Kit = kitEnabled ? lazy(() => import("@/routes/kit")) : null
const KitShell = kitEnabled ? lazy(() => import("@/routes/kit-shell")) : null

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
      {KitShell ? (
        <Route
          path="/__kit/shell"
          element={
            <Suspense fallback={null}>
              <KitShell />
            </Suspense>
          }
        />
      ) : null}
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
