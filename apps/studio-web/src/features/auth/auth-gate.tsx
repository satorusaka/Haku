import { ReloadIcon } from "@hugeicons/core-free-icons"
import { useEffect, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Navigate, Outlet, useLocation, useNavigate } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState } from "@/api/queries"
import { expectSessionEnd, onSessionEnded } from "@/api/query-client"
import { useStudioStream } from "@/api/studio-stream"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { usePageTitle } from "@/hooks/use-page-title"
import { SessionProvider } from "@/session/session"

export function AuthMessage({ title, children }: { title: string; children?: ReactNode }) {
  usePageTitle()
  return (
    <main className="grid min-h-dvh place-items-center bg-haku-canvas px-4 text-haku-primary">
      <div className="grid max-w-md justify-items-center gap-3 text-center">
        <h1 className="text-xl">{title}</h1>
        {children}
      </div>
    </main>
  )
}

export function AuthGate() {
  const auth = useAuthState()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  // A signed-in Studio starts here: a session ended on purpose before this one is over.
  useEffect(() => expectSessionEnd(false), [])
  useEffect(() => onSessionEnded(() => {
    queryClient.clear()
    navigate("/sign-in?ended=1", { replace: true, state: { from: pathname + search } })
  }), [queryClient, navigate, pathname, search])

  const signOut = useMutation({
    mutationFn: () => { expectSessionEnd(); return studioApi.signOut() },
    onError: () => expectSessionEnd(false),
    onSuccess: () => {
      queryClient.clear()
      navigate("/sign-in", { replace: true })
    },
  })

  if (auth.isPending) return <AuthMessage title="Loading Studio"><Spinner /></AuthMessage>
  if (auth.isError) return <AuthMessage title="Couldn’t reach Haku">
    <p>{problemMessage(auth.error)}</p>
    <Button variant="outline" onClick={() => void auth.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
  </AuthMessage>
  if (auth.data.bootstrapRequired) return <Navigate to="/setup" replace />
  if (!auth.data.account) return <Navigate to="/sign-in" replace state={{ from: pathname + search }} />

  return (
    <SessionProvider value={{
      account: auth.data.account,
      signOut: () => { if (!signOut.isPending) signOut.mutate() },
      signOutError: signOut.isError ? problemMessage(signOut.error) : undefined,
    }}>
      <LiveConnection />
      <Outlet />
    </SessionProvider>
  )
}

/** The tab's live connection to the server, while it is signed in (HAK-425). */
function LiveConnection() {
  useStudioStream(useQueryClient())
  return null
}
