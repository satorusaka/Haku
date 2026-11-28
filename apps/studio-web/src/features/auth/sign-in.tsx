import { useRef, useState, type FormEvent } from "react"
import {
  AlertCircleIcon as CircleAlertIcon,
  ArrowRight02Icon,
  ViewIcon as EyeIcon,
  ViewOffSlashIcon as EyeOffIcon,
  InformationCircleIcon as InfoIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Navigate, useLocation, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useAuthState } from "@/api/queries"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardPanel } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { Brand } from "@/shell/app-shell"
import { AuthMessage } from "./auth-gate"

export function SignInPage() {
  const auth = useAuthState()
  const queryClient = useQueryClient()
  const location = useLocation()
  const [params] = useSearchParams()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [touched, setTouched] = useState({ username: false, password: false })
  const [submitted, setSubmitted] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const { from, accountNotice } = (location.state as { from?: string; accountNotice?: string } | null) ?? {}
  const destination = from && /^\/(?:overview|displays|integrations|spaces|people|account|diagnostics|activity|extensions)(?:[/?]|$)/.test(from) ? from : "/displays"

  const signIn = useMutation({
    mutationFn: () => studioApi.signIn(username.trim(), password),
    onSuccess: async account => {
      await queryClient.cancelQueries()
      queryClient.clear()
      queryClient.setQueryData(keys.auth, { bootstrapRequired: false, oidcAvailable: auth.data?.oidcAvailable ?? false, account })
    },
    onError: () => {
      setPassword("")
      setPasswordVisible(false)
      setSubmitted(false)
      setTouched(t => ({ ...t, password: false }))
      passwordRef.current?.focus()
    },
  })
  const oidc = useMutation({
    mutationFn: studioApi.startOidc,
    onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
  })

  if (auth.data?.account) return <Navigate to={destination} replace />
  if (auth.isPending) return <AuthMessage title="Loading Studio"><Spinner /></AuthMessage>
  if (auth.isError) return <AuthMessage title="Couldn’t reach Haku">
    <p>{problemMessage(auth.error)}</p>
    <Button variant="outline" onClick={() => void auth.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
  </AuthMessage>
  if (auth.data.bootstrapRequired) return <AuthMessage title="Haku needs its first Owner">
    <p>Use the one-time code from the server console to set up the first Owner in the reference Studio.</p>
  </AuthMessage>

  const usernameError = !username.trim() && (submitted || touched.username)
  const passwordError = !password && (submitted || touched.password)
  const pending = signIn.isPending || oidc.isPending || oidc.isSuccess
  const failure = signIn.error ?? oidc.error
  const ended = params.get("ended") === "1"
  const oidcFailed = params.get("oidc") === "failed"

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setSubmitted(true)
    if (!username.trim()) return usernameRef.current?.focus()
    if (!password) return passwordRef.current?.focus()
    oidc.reset()
    signIn.mutate()
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px] px-4 py-8">
      <Card className="w-full max-w-[400px]">
        <CardHeader className="gap-4 px-6 pt-6 sm:px-8 sm:pt-8">
          <Brand label="Haku" />
          <h1 className="text-2xl font-normal">Sign in to Haku</h1>
          <p className="text-sm text-muted-foreground">
            {auth.data.oidcAvailable ? "Use your Haku account or your identity provider." : "Use your Haku account."}
          </p>
        </CardHeader>
        <CardPanel className="px-6 pb-6 sm:px-8 sm:pb-8">
          {accountNotice && !failure && <Alert variant="info" className="mb-5" role="status">{accountNotice}</Alert>}
          {(failure || ended || oidcFailed) && (
            <Alert variant={failure || oidcFailed ? "error" : "info"} className="mb-5" role={failure || oidcFailed ? "alert" : "status"}>
              {failure || oidcFailed ? <StudioIcon icon={CircleAlertIcon} aria-hidden /> : <StudioIcon icon={InfoIcon} aria-hidden />}
              <AlertTitle>{failure ? problemMessage(failure, "sign-in") : oidcFailed ? "Sign-in with your identity provider didn’t finish." : "Your session ended."}</AlertTitle>
              {!failure && <AlertDescription>{oidcFailed ? "Try again, or use your Haku username and password." : "Sign in again to continue."}</AlertDescription>}
            </Alert>
          )}
          <form className="grid gap-5" onSubmit={submit} noValidate>
            <Field invalid={usernameError}>
              <FieldLabel>Username</FieldLabel>
              <Input ref={usernameRef} name="username" autoComplete="username" autoCapitalize="off" spellCheck={false}
                maxLength={64} value={username} onChange={event => setUsername(event.target.value)}
                onBlur={() => setTouched(value => ({ ...value, username: true }))} required />
              {usernameError ? <FieldError match>Enter your Haku username.</FieldError> : <FieldDescription>Your Haku username.</FieldDescription>}
            </Field>
            <Field invalid={passwordError}>
              <FieldLabel>Password</FieldLabel>
              <InputGroup>
                <InputGroupInput ref={passwordRef} type={passwordVisible ? "text" : "password"} name="password"
                  autoComplete="current-password" autoCapitalize="off" spellCheck={false} maxLength={256}
                  value={password} onChange={event => setPassword(event.target.value)}
                  onBlur={() => setTouched(value => ({ ...value, password: true }))} required />
                <InputGroupAddon align="inline-end">
                  <Button type="button" variant="ghost" size="icon-xs" aria-label={passwordVisible ? "Hide password" : "Show password"}
                    onClick={() => setPasswordVisible(visible => !visible)}>
                    {passwordVisible ? <StudioIcon icon={EyeOffIcon} aria-hidden /> : <StudioIcon icon={EyeIcon} aria-hidden />}
                  </Button>
                </InputGroupAddon>
              </InputGroup>
              {passwordError && <FieldError match>Enter your password.</FieldError>}
            </Field>
            <Button variant="jade" type="submit" loading={signIn.isPending} disabled={pending}>Sign in</Button>
          </form>
          {auth.data.oidcAvailable && <div className="mt-5 border-t pt-5">
            <Button variant="outline" className="w-full" loading={oidc.isPending || oidc.isSuccess} disabled={pending}
              onClick={() => { signIn.reset(); oidc.mutate() }}>Continue with OpenID Connect<StudioIcon icon={ArrowRight02Icon} /></Button>
          </div>}
        </CardPanel>
      </Card>
    </main>
  )
}
