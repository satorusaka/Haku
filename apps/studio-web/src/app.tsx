import { lazy, Suspense, useEffect, useState } from "react"
import { Navigate, Route, Routes, useLocation, useParams } from "react-router"
import { useAuthState } from "@/api/queries"

import { AuthGate, AuthWait } from "@/features/auth/auth-gate"
import { SignInPage } from "@/features/auth/sign-in"
import { forgetReturnPath, keptReturnPath } from "@/features/auth/return-path"
import { EditorLoading } from "@/features/editor/editor-loading"
import { StudioShell } from "@/features/studio-shell"
import { LiveEditor, studioPages } from "@/pages"
import { NotFound } from "@/routes/not-found"

// The kit ships only in dev builds, or when using the visual test mode for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.MODE === "visual"
const Kit = kitEnabled ? lazy(() => import("@/routes/kit")) : null

const EditorFixture = kitEnabled ? lazy(() => import("@/routes/editor-fixture")) : null
const EditorOptionIconsFixture = kitEnabled ? lazy(() => import("@/routes/editor-option-icons-fixture")) : null
const ShellFixture = kitEnabled ? lazy(() => import("@/routes/shell-fixture")) : null
const IntegrationResourcesFixture = kitEnabled ? lazy(() => import("@/routes/integration-resources-fixture")) : null
const SetupEntry = lazy(() => import("@/features/setup/setup").then(module => ({ default: module.SetupEntry })))
const Setup = lazy(() => import("@/features/setup/setup"))
const JoinStudio = lazy(() => import("@/features/auth/join-studio"))

/** The editor's frame while its own code downloads, before it can ask for the display. */
function EditorCodeLoading() {
  const { displayId = "" } = useParams()
  return <EditorLoading displayId={displayId} frameOnly />
}

function StudioIndex() {
  const { search } = useLocation()
  const [destination] = useState(keptReturnPath)
  useEffect(forgetReturnPath, [])
  const oidc = new URLSearchParams(search).get("oidc")
  if (oidc === "linked") return <Navigate to="/account?oidc=linked" replace />
  if (oidc === "failed") return <OidcFailure />
  return <Navigate to={destination} replace />
}

function OidcFailure() {
  const auth = useAuthState()
  if (auth.isPending) return <AuthWait />
  return <Navigate to={auth.data?.account ? "/account?oidc=failed" : "/sign-in?oidc=failed"} replace />
}

const WidgetLab = import.meta.env.DEV && import.meta.env.MODE === "lab"
  ? lazy(() => import("@/features/editor/widget-lab"))
  : null

export function App() {
  if (WidgetLab) return <Suspense fallback={null}><WidgetLab /></Suspense>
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
      {EditorFixture && <Route path="/__editor" element={<Suspense fallback={null}><EditorFixture /></Suspense>} />}
      {EditorOptionIconsFixture && <Route path="/__editor/icons" element={<Suspense fallback={null}><EditorOptionIconsFixture /></Suspense>} />}
      {IntegrationResourcesFixture && <Route path="/__integration/resources" element={<Suspense fallback={null}><IntegrationResourcesFixture /></Suspense>} />}
      {ShellFixture && <Route path="/__shell/:destination?/:displayId?" element={<Suspense fallback={null}><ShellFixture /></Suspense>} />}
      <Route path="/" element={<StudioIndex />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/join" element={<Suspense fallback={null}><JoinStudio /></Suspense>} />
      <Route path="/setup" element={<Suspense fallback={null}><SetupEntry /></Suspense>} />
      <Route element={<AuthGate />}>
        <Route path="/setup/:step" element={<Suspense fallback={null}><Setup /></Suspense>} />
        <Route path="/displays/:displayId/editor" element={<Suspense fallback={<EditorCodeLoading />}><LiveEditor /></Suspense>} />
        {/* The shell draws the page its address names (pages.ts), so it stays put from one page to the next. */}
        <Route element={<StudioShell />}>
          {studioPages.flatMap(page => page.paths.map(path => <Route key={path} path={path} />))}
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
