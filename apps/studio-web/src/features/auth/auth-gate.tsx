import { useEffect, type ReactNode } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Navigate, useLocation, useNavigate } from "react-router"

import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useAuthState } from "@/api/queries"
import { onSessionEnded } from "@/api/query-client"
import { EmptyState } from "@/components/haku/empty-state"
import { HakuLogo } from "@/components/haku/logo"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { SessionProvider } from "@/session/session"

export function FullPageMessage({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface-canvas px-4">
      <div className="grid max-w-md justify-items-center gap-6">
        <HakuLogo />
        {children}
      </div>
    </main>
  )
}

/** Resolves the signed-in account from GET /auth/state and guards the Studio routes. */
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthState()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()

  // Any 401 (other than a wrong password) ends the session: clear cached data and go to sign-in.
  useEffect(
    () =>
      onSessionEnded(() => {
        queryClient.clear()
        navigate("/sign-in?ended=1", { replace: true, state: { from: location.pathname + location.search } })
      }),
    [queryClient, navigate, location]
  )

  const signOut = useMutation({
    mutationFn: studioApi.signOut,
    onSettled: () => {
      queryClient.clear()
      navigate("/sign-in", { replace: true })
    },
  })

  if (auth.isPending) {
    return (
      <FullPageMessage>
        <Spinner label="Loading Studio" className="size-5 text-text-secondary" />
      </FullPageMessage>
    )
  }

  if (auth.isError) {
    return (
      <FullPageMessage>
        <EmptyState
          variant="error"
          title="Couldn’t reach Haku"
          description={problemMessage(auth.error)}
          action={
            <Button variant="secondary" onClick={() => auth.refetch()} loading={auth.isFetching}>
              Try again
            </Button>
          }
        />
      </FullPageMessage>
    )
  }

  if (auth.data.bootstrapRequired) {
    return (
      <FullPageMessage>
        <EmptyState
          title="Haku needs its first Owner"
          description="Create the Owner account with the one-time setup code from the server console. Account setup isn’t in the new Studio yet."
        />
      </FullPageMessage>
    )
  }

  if (!auth.data.account) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />
  }

  return (
    <SessionProvider
      value={{
        account: { id: auth.data.account.id, username: auth.data.account.username, role: auth.data.account.role },
        signOut: () => signOut.mutate(),
      }}
    >
      {children}
    </SessionProvider>
  )
}

/** Clears cached server data after sign-in so the next account never sees the previous one's. */
export function useAfterSignIn() {
  const queryClient = useQueryClient()
  return async () => {
    queryClient.removeQueries({ predicate: query => query.queryKey[0] !== keys.auth[0] })
    await queryClient.invalidateQueries({ queryKey: keys.auth })
  }
}
