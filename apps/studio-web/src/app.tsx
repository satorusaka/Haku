import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react"
import { Route, Routes } from "react-router"

import { NotFound } from "@/routes/not-found"

// The kit ships only in dev builds, or when VITE_HAKU_KIT=1 for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.VITE_HAKU_KIT === "1"

const kitRoutes: Array<[string, LazyExoticComponent<ComponentType>]> = kitEnabled
  ? [
      ["/__kit", lazy(() => import("@/routes/kit"))],
      ["/__kit/shell", lazy(() => import("@/routes/kit-shell"))],
      ["/__kit/templates", lazy(() => import("@/routes/kit-templates"))],
    ]
  : []

export function App() {
  return (
    <Routes>
      {kitRoutes.map(([path, Page]) => (
        <Route
          key={path}
          path={path}
          element={
            <Suspense fallback={null}>
              <Page />
            </Suspense>
          }
        />
      ))}
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
