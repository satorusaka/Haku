import { lazy, Suspense } from "react"
import { Route, Routes } from "react-router"

import { NotFound } from "@/routes/not-found"

// The kit ships only in dev builds, or when using the visual test mode for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.MODE === "visual"
const Kit = kitEnabled ? lazy(() => import("@/routes/kit")) : null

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
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
