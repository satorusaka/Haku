import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react"
import { Navigate, Route, Routes } from "react-router"

import { AuthGate } from "@/features/auth/auth-gate"
import { SignInPage } from "@/features/auth/sign-in"
import { DisplayDetailPage } from "@/features/displays/display-detail-page"
import { DisplaysPage } from "@/features/displays/displays-page"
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
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/" element={<Navigate to="/displays" replace />} />
      <Route
        path="/displays"
        element={
          <AuthGate>
            <DisplaysPage />
          </AuthGate>
        }
      />
      <Route
        path="/displays/:displayId"
        element={
          <AuthGate>
            <DisplayDetailPage />
          </AuthGate>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
