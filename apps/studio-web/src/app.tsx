import { lazy, Suspense } from "react"
import { Navigate, Route, Routes, useLocation, useParams } from "react-router"
import { useAuthState } from "@/api/queries"

import { AuthGate } from "@/features/auth/auth-gate"
import { SignInPage } from "@/features/auth/sign-in"
import { EditorLoading } from "@/features/editor/editor-loading"
import { NotFound } from "@/routes/not-found"
import { useIsOwner } from "@/session/session"

// The kit ships only in dev builds, or when using the visual test mode for visual review.
export const kitEnabled = import.meta.env.DEV || import.meta.env.MODE === "visual"
const Kit = kitEnabled ? lazy(() => import("@/routes/kit")) : null

const LiveEditor = lazy(() => import("@/features/editor/live-editor"))
const EditorFixture = kitEnabled ? lazy(() => import("@/routes/editor-fixture")) : null
const EditorOptionIconsFixture = kitEnabled ? lazy(() => import("@/routes/editor-option-icons-fixture")) : null
const ShellFixture = kitEnabled ? lazy(() => import("@/routes/shell-fixture")) : null
const IntegrationResourcesFixture = kitEnabled ? lazy(() => import("@/routes/integration-resources-fixture")) : null
const DisplayFleet = lazy(() => import("@/features/displays/display-fleet").then(module => ({ default: module.DisplayFleet })))
const LiveDisplayOverview = lazy(() => import("@/features/displays/live-overview").then(module => ({ default: module.LiveDisplayOverview })))
const Integrations = lazy(() => import("@/features/integrations/integration-list"))
const IntegrationDetail = lazy(() => import("@/features/integrations/integration-detail"))
const ReplaceIntegration = lazy(() => import("@/features/integrations/replace-integration"))
const AddIntegration = lazy(() => import("@/features/integrations/add-integration"))
const SetupEntry = lazy(() => import("@/features/setup/setup").then(module => ({ default: module.SetupEntry })))
const Setup = lazy(() => import("@/features/setup/setup"))
const Overview = lazy(() => import("@/features/overview/overview"))
const RedesignMock = lazy(() => import("@/features/extensions/mock/redesign"))
const Round2 = lazy(() => import("@/features/extensions/mock/round2"))
const Extensions = lazy(() => import("@/features/extensions/extensions").then(module => ({ default: () => <module.default /> })))
const InstalledExtensions = lazy(() => import("@/features/extensions/extensions").then(module => ({ default: module.InstalledExtensions })))
const ExtensionUpdates = lazy(() => import("@/features/extensions/extensions").then(module => ({ default: module.ExtensionUpdatesPage })))
const ExtensionSources = lazy(() => import("@/features/extensions/extensions").then(module => ({ default: module.ExtensionSources })))
const ExtensionDetail = lazy(() => import("@/features/extensions/extension-detail"))
const Spaces = lazy(() => import("@/features/spaces/spaces").then(module => ({ default: module.Spaces })))
const SpaceDetail = lazy(() => import("@/features/spaces/spaces").then(module => ({ default: module.SpaceDetail })))
const People = lazy(() => import("@/features/people/people"))
const HouseholdSettings = lazy(() => import("@/features/settings/household-settings"))
const HouseholdCalendars = lazy(() => import("@/features/settings/household-calendars"))
const JoinStudio = lazy(() => import("@/features/auth/join-studio"))
const AccountSettings = lazy(() => import("@/features/account/account-settings"))
const About = lazy(() => import("@/features/about/about"))
const OwnerActivity = lazy(() => import("@/features/operations/activity"))

function OwnerRoute({ screen: Screen }: { screen: typeof Integrations }) {
  const isOwner = useIsOwner()
  return isOwner ? <Suspense fallback={null}><Screen /></Suspense> : <Navigate to="/overview" replace />
}

/** The editor's frame while its own code downloads, before it can ask for the display. */
function EditorCodeLoading() {
  const { displayId = "" } = useParams()
  return <EditorLoading displayId={displayId} frameOnly />
}

function StudioIndex() {
  const { search } = useLocation()
  const oidc = new URLSearchParams(search).get("oidc")
  if (oidc === "linked") return <Navigate to="/account?oidc=linked" replace />
  if (oidc === "failed") return <OidcFailure />
  return <Navigate to="/overview" replace />
}

function OidcFailure() {
  const auth = useAuthState()
  if (auth.isPending) return null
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
        <Route path="/overview" element={<Suspense fallback={null}><Overview /></Suspense>} />
        <Route path="/displays" element={<Suspense fallback={null}><DisplayFleet /></Suspense>} />
        <Route path="/displays/add" element={<Suspense fallback={null}><DisplayFleet /></Suspense>} />
        <Route path="/displays/:displayId/editor" element={<Suspense fallback={<EditorCodeLoading />}><LiveEditor /></Suspense>} />
        <Route path="/displays/:displayId" element={<Suspense fallback={null}><LiveDisplayOverview /></Suspense>} />
        <Route path="/spaces" element={<Suspense fallback={null}><Spaces /></Suspense>} />
        <Route path="/spaces/:spaceId" element={<Suspense fallback={null}><SpaceDetail /></Suspense>} />
        <Route path="/people" element={<OwnerRoute screen={People} />} />
        <Route path="/account" element={<Suspense fallback={null}><AccountSettings /></Suspense>} />
        <Route path="/about" element={<Suspense fallback={null}><About /></Suspense>} />
        <Route path="/settings" element={<OwnerRoute screen={HouseholdSettings} />} />
        <Route path="/settings/calendars" element={<OwnerRoute screen={HouseholdCalendars} />} />
        <Route path="/activity" element={<OwnerRoute screen={OwnerActivity} />} />
        <Route path="/integrations" element={<OwnerRoute screen={Integrations} />} />
        <Route path="/integrations/new" element={<OwnerRoute screen={AddIntegration} />} />
        <Route path="/integrations/:integrationId/replace" element={<OwnerRoute screen={ReplaceIntegration} />} />
        <Route path="/integrations/:integrationId" element={<OwnerRoute screen={IntegrationDetail} />} />
        {["discover", "installed", "updates", "sources", "extension", "extension-releases", "extension-table", "extension-dialog"].map(page => <Route key={page} path={`/extensions-mock/${page}`} element={<RedesignMock page={page} />} />)}
        {["r2-discover-a", "r2-discover-b", "r2-discover-grid", "r2-updates", "r2-sources", "r2-extension", "r2-releases"].map(page => <Route key={page} path={`/extensions-mock/${page}`} element={<Round2 page={page} />} />)}
        <Route path="/extensions" element={<OwnerRoute screen={Extensions} />} />
        <Route path="/extensions/installed" element={<OwnerRoute screen={InstalledExtensions} />} />
        <Route path="/extensions/updates" element={<OwnerRoute screen={ExtensionUpdates} />} />
        <Route path="/extensions/sources" element={<OwnerRoute screen={ExtensionSources} />} />
        <Route path="/extensions/:owner/:repo" element={<OwnerRoute screen={ExtensionDetail} />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
