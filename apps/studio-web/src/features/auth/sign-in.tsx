import { useEffect, useRef, useState, type FormEvent } from "react"
import {
  AlertCircleIcon as CircleAlertIcon,
  ArrowRight02Icon,
  ViewIcon as EyeIcon,
  ViewOffSlashIcon as EyeOffIcon,
  InformationCircleIcon as InfoIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { dotted } from "@/components/haku/dotted"
import { cn } from "@/lib/utils"
import { StudioIcon } from "@/components/haku/icon"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Navigate, useLocation, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useAuthState } from "@/api/queries"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardPanel } from "@/components/ui/card"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Brand } from "@/shell/app-shell"
import { usePageTitle } from "@/hooks/use-page-title"
import { AuthMessage, AuthWait } from "./auth-gate"
import { keepReturnPath, returnPath } from "./return-path"

export function SignInPage() {
  usePageTitle("Sign in")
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

  const { from, accountNotice, signedOut } = (location.state as { from?: string; accountNotice?: string; signedOut?: boolean } | null) ?? {}
  const destination = returnPath(from)
  const ended = params.get("ended") === "1"
  const oidcFailed = params.get("oidc") === "failed"

  const signIn = useMutation({
    // The state read after signing in also says whether guided setup is still open.
    mutationFn: async () => { await studioApi.signIn(username.trim(), password); return studioApi.authState() },
    onSuccess: async state => {
      await queryClient.cancelQueries()
      queryClient.clear()
      queryClient.setQueryData(keys.auth, state)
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
    onSuccess: ({ redirectUrl }) => { keepReturnPath(destination); window.location.assign(redirectUrl) },
  })
  const { mutate: startOidc, reset: resetOidc } = oidc

  // With passwords off, go straight to the provider. Not after signing out, a session that ended or a failed attempt:
  // the provider often still knows the person, so that would sign them straight back in, or loop.
  const automatic = auth.data?.oidcOnly === true && !auth.data.account && !signedOut && !accountNotice && !ended && !oidcFailed
  const started = useRef(false)
  useEffect(() => {
    if (!automatic || started.current) return
    started.current = true
    startOidc()
  }, [automatic, startOidc])
  // Coming back from the provider with the browser's Back button can show this page as it was left, still busy.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) resetOidc() }
    window.addEventListener("pageshow", shown)
    return () => window.removeEventListener("pageshow", shown)
  }, [resetOidc])

  if (auth.data?.account) return <Navigate to={destination} replace />
  if (auth.isPending) return <AuthWait />
  if (auth.isError) return <AuthMessage title="Couldn’t reach Haku">
    <p>{problemMessage(auth.error)}</p>
    <Button variant="outline" onClick={() => void auth.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
  </AuthMessage>
  if (auth.data.bootstrapRequired) return <Navigate to="/setup" replace />
  if (automatic && !oidc.isError && (!started.current || oidc.isPending || oidc.isSuccess)) return <AuthWait />

  const usernameError = !username.trim() && (submitted || touched.username)
  const passwordError = !password && (submitted || touched.password)
  const pending = signIn.isPending || oidc.isPending || oidc.isSuccess
  const failure = signIn.error ?? oidc.error
  const { oidcOnly } = auth.data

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
    <main className={cn("grid min-h-dvh place-items-center px-4 py-8", dotted)}>
      <Card className="w-full max-w-[400px]">
        <CardHeader className="gap-4 px-6 pt-6 sm:px-8 sm:pt-8">
          <Brand label="Haku" />
          <h1 className="text-2xl font-normal">Sign in to Haku</h1>
        </CardHeader>
        <CardPanel className="px-6 pb-6 sm:px-8 sm:pb-8">
          {accountNotice && !failure && <Alert variant="info" className="mb-5" role="status">{accountNotice}</Alert>}
          {(failure || ended || oidcFailed) && (
            <Alert variant={failure || oidcFailed ? "error" : "info"} className="mb-5" role={failure || oidcFailed ? "alert" : "status"}>
              {failure || oidcFailed ? <StudioIcon icon={CircleAlertIcon} aria-hidden /> : <StudioIcon icon={InfoIcon} aria-hidden />}
              <AlertTitle>{failure ? problemMessage(failure, "sign-in") : oidcFailed ? "Sign-in with your identity provider didn’t finish." : "Your session ended."}</AlertTitle>
              {!failure && <AlertDescription>{oidcFailed ? oidcOnly ? "Try again. Your Haku account must be linked to the provider." : "Try again, or use your Haku username and password." : "Sign in again to continue."}</AlertDescription>}
            </Alert>
          )}
          {!oidcOnly && <form className="grid gap-5" onSubmit={submit} noValidate>
            <Field invalid={usernameError}>
              <FieldLabel>Username</FieldLabel>
              <Input ref={usernameRef} name="username" autoComplete="username" autoCapitalize="off" spellCheck={false}
                maxLength={64} value={username} onChange={event => setUsername(event.target.value)}
                onBlur={() => setTouched(value => ({ ...value, username: true }))} required />
              {usernameError && <FieldError match>Enter your Haku username.</FieldError>}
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
          </form>}
          {auth.data.oidcAvailable && <div className={cn(!oidcOnly && "mt-5 border-t pt-5")}>
            <Button variant={oidcOnly ? "jade" : "outline"} className="w-full" loading={oidc.isPending || oidc.isSuccess} disabled={pending}
              onClick={() => { signIn.reset(); startOidc() }}>Continue with OpenID Connect<StudioIcon icon={ArrowRight02Icon} /></Button>
          </div>}
        </CardPanel>
      </Card>
    </main>
  )
}
