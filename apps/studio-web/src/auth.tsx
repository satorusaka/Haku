import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { RequestError } from '@haku/browser'
import { studioV1 } from '@haku/browser/v1'
import { Brand } from '@studio/components/shell'
import { SecretInput } from '@studio/components/secret-input'
import { Alert, AlertDescription, AlertTitle } from '@studio/components/ui/alert'
import { Button } from '@studio/components/ui/button'
import { Input } from '@studio/components/ui/input'
import { Skeleton } from '@studio/components/ui/skeleton'
import { requestMessage } from './requests.ts'

type AuthState = Awaited<ReturnType<typeof studioV1.authState>>
export type Account = NonNullable<AuthState['account']>

function AuthPanel({ children }: React.PropsWithChildren) {
  return (
    <main className="studio-auth flex min-h-dvh items-center justify-center px-4 py-10">
      <section className="w-full max-w-100 space-y-6 rounded-dialog border border-border-strong bg-surface-overlay p-6 sm:p-8">
        <Brand />
        {children}
      </section>
    </main>
  )
}

export function AuthGate({ state, error, expired, retry, onSignIn }: {
  state?: AuthState
  error?: unknown
  expired: boolean
  retry: () => void
  onSignIn: (account: Account) => void
}) {
  const [busy, setBusy] = useState<'local' | 'oidc'>()
  const [failure, setFailure] = useState<string>()
  const [oidcFailed] = useState(() => new URLSearchParams(location.search).get('oidc') === 'failed')

  useEffect(() => {
    if (oidcFailed) {
      const url = new URL(location.href)
      url.searchParams.delete('oidc')
      history.replaceState(history.state, '', url)
    }
  }, [oidcFailed])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy('local')
    setFailure(undefined)
    try {
      onSignIn(await studioV1.signIn(String(form.get('username')).trim(), String(form.get('password'))))
    } catch (error) {
      setFailure(error instanceof RequestError && error.status === 401
        ? 'The username or password didn’t match. Check both and try again.'
        : requestMessage(error, 'Check the Haku server connection and try signing in again.'))
    } finally {
      setBusy(undefined)
    }
  }

  async function startOidc() {
    if (busy) return
    setBusy('oidc')
    setFailure(undefined)
    try {
      const { redirectUrl } = await studioV1.startOidc({ intent: 'sign-in' })
      location.assign(redirectUrl)
    } catch (error) {
      setFailure(requestMessage(error, 'The identity provider couldn’t be reached. Try again or use your Haku account.'))
      setBusy(undefined)
    }
  }

  if (!state) return <AuthPanel>{error ? <>
    <h1 className="text-studio-title">Can’t connect to Haku</h1>
    <p className="text-text-secondary">{requestMessage(error, 'Check the server connection and try again.')}</p>
    <Button onClick={retry}>Retry connection</Button>
  </> : <div role="status" aria-label="Connecting to Haku" className="space-y-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>}</AuthPanel>

  if (state.bootstrapRequired) return <AuthPanel>
    <h1 className="text-studio-title">Set up Haku</h1>
    <p className="text-text-secondary">Create the Owner account in bundled Studio with the setup code from the server console, then return here to sign in.</p>
    <Button onClick={retry}>Check setup</Button>
  </AuthPanel>

  return <AuthPanel>
    <h1 className="text-studio-title">Sign in to Haku</h1>
    <p className="text-text-secondary">{state.oidcAvailable ? 'Use your Haku account or your identity provider.' : 'Use your Haku account.'}</p>
    {expired && <Alert variant="info" role="status"><AlertTitle>Session ended</AlertTitle><AlertDescription>Sign in again to return to your page.</AlertDescription></Alert>}
    {(failure || oidcFailed) && <Alert variant="destructive"><AlertTitle>Couldn’t sign in</AlertTitle><AlertDescription>{failure ?? 'The identity flow didn’t complete. Try again or use your Haku account.'}</AlertDescription></Alert>}
    <form className="space-y-5" onSubmit={event => void signIn(event)}>
      <div className="grid gap-2">
        <label className="font-mono text-studio-label text-text-secondary uppercase" htmlFor="studio-username">Username</label>
        <Input id="studio-username" name="username" autoComplete="username" required maxLength={64} />
        <p className="text-studio-caption text-text-secondary">Your Haku username.</p>
      </div>
      <div className="grid gap-2">
        <label className="font-mono text-studio-label text-text-secondary uppercase" htmlFor="studio-password">Password</label>
        <SecretInput id="studio-password" name="password" autoComplete="current-password" required maxLength={256} />
      </div>
      <Button type="submit" className="w-full" disabled={busy === 'oidc'} loading={busy === 'local'}>Sign in</Button>
    </form>
    {state.oidcAvailable && <div className="border-t border-border-default pt-5">
      <Button variant="secondary" className="w-full" disabled={busy === 'local'} loading={busy === 'oidc'} onClick={() => void startOidc()}>Continue with OpenID Connect</Button>
    </div>}
  </AuthPanel>
}
