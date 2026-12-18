import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query"
import { RequestError } from "@haku/browser"

import { isUnauthorized } from "@/api/errors"

type Listener = () => void
const sessionEndedListeners = new Set<Listener>()

/** AuthGate subscribes; any 401 that isn't a wrong password means the session ended. */
export function onSessionEnded(listener: Listener) {
  sessionEndedListeners.add(listener)
  return () => {
    sessionEndedListeners.delete(listener)
  }
}

/** The session is over: AuthGate clears Studio and goes to sign-in. */
export function endSession() {
  sessionEndedListeners.forEach(listener => listener())
}

const handle = (error: unknown) => {
  if (isUnauthorized(error)) endSession()
}

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        // Never retry Problem responses below 500; retry network failures and 5xx twice.
        retry: (count, error) => !(error instanceof RequestError && error.status < 500) && count < 2,
      },
      mutations: { retry: false },
    },
  })
}
