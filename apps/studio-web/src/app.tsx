import { useCallback, useEffect, useReducer, useState } from 'react'
import { studioV1 } from '@haku/browser/v1'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { StudioShell } from '@studio/components/shell'
import { TooltipProvider } from '@studio/components/ui/tooltip'
import { toast } from 'sonner'
import { AuthGate } from './auth.tsx'
import type { Account } from './auth.tsx'
import { DisplayOverview } from './display-overview.tsx'
import { Displays } from './displays.tsx'
import { requestMessage, signedOut } from './requests.ts'

type AuthState = Awaited<ReturnType<typeof studioV1.authState>>

function Studio() {
  const [auth, setAuth] = useState<AuthState>()
  const [authError, setAuthError] = useState<unknown>()
  const [expired, setExpired] = useState(false)
  const [health, setHealth] = useState<'ready' | 'unavailable'>()
  const [version, retry] = useReducer((value: number) => value + 1, 0)

  useEffect(() => {
    const controller = new AbortController()
    setAuthError(undefined)
    void studioV1.authState(controller.signal).then(
      state => { if (!controller.signal.aborted) setAuth(state) },
      (error: unknown) => { if (!controller.signal.aborted) setAuthError(error) },
    )
    return () => controller.abort()
  }, [version])

  const account = auth?.account
  useEffect(() => {
    if (!account) return
    const controller = new AbortController()
    void fetch('/health/ready', { cache: 'no-store', signal: controller.signal }).then(
      response => { if (!controller.signal.aborted) setHealth(response.ok ? 'ready' : 'unavailable') },
      () => { if (!controller.signal.aborted) setHealth('unavailable') },
    )
    return () => controller.abort()
  }, [account])

  const expireSession = useCallback(() => {
    setExpired(true)
    setAuth(auth => auth && { ...auth, account: null })
  }, [])

  function signIn(account: Account) {
    setExpired(false)
    setAuth(auth => auth && { ...auth, account })
  }

  async function signOut() {
    try {
      await studioV1.signOut()
    } catch (error) {
      if (!signedOut(error)) {
        toast.error(requestMessage(error, 'Check the server connection and try signing out again.'))
        return
      }
    }
    setExpired(false)
    setAuth(auth => auth && { ...auth, account: null })
  }

  if (!account) return <TooltipProvider><AuthGate state={auth} error={authError} expired={expired} retry={retry} onSignIn={signIn} /></TooltipProvider>

  return (
    <StudioShell account={account} displaysHref={`${import.meta.env.BASE_URL}displays`} onSignOut={() => void signOut()} health={health}>
      <Routes>
        <Route path="/displays" element={<Displays key={account.id} account={account} expireSession={expireSession} />} />
        <Route path="/displays/:displayId" element={<DisplayOverview key={account.id} account={account} expireSession={expireSession} />} />
        <Route path="*" element={<Navigate to="/displays" replace />} />
      </Routes>
    </StudioShell>
  )
}

export function App() {
  return <BrowserRouter basename={import.meta.env.BASE_URL}><Studio /></BrowserRouter>
}
