import { useRef, useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router"
import { Alert02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons"

import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState } from "@/api/queries"
import { useAfterSignIn } from "@/features/auth/auth-gate"
import { HakuLogo } from "@/components/haku/logo"
import { Icon } from "@/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { SecretInput } from "@/components/ui/secret-input"
import { Separator } from "@/components/ui/separator"

type Errors = { username?: string; password?: string }

function validate(username: string, password: string): Errors {
  return {
    username: username.trim() ? undefined : "Enter your Haku username.",
    password: password ? undefined : "Enter your password.",
  }
}

/** O2 · Sign in. Local accounts and, when configured, OpenID Connect (D5). */
export function SignInPage() {
  const auth = useAuthState()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const afterSignIn = useAfterSignIn()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [touched, setTouched] = useState<{ username?: boolean; password?: boolean }>({})
  const [submitted, setSubmitted] = useState(false)
  const usernameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const from = (location.state as { from?: string } | null)?.from
  const destination = from && from !== "/sign-in" ? from : "/displays"

  const signIn = useMutation({
    mutationFn: () => studioApi.signIn(username.trim(), password),
    onSuccess: async () => {
      await afterSignIn()
      navigate(destination, { replace: true })
    },
    onError: () => {
      setPassword("")
      passwordRef.current?.focus()
    },
  })
  const oidc = useMutation({
    mutationFn: studioApi.startOidc,
    onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
  })

  if (auth.data?.account) return <Navigate to={destination} replace />

  const errors = validate(username, password)
  const show = (field: keyof Errors) => (submitted || touched[field]) && errors[field]

  function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (errors.username) return usernameRef.current?.focus()
    if (errors.password) return passwordRef.current?.focus()
    signIn.mutate()
  }

  const oidcAvailable = auth.data?.oidcAvailable ?? false
  const notice = params.get("ended")
    ? { tone: "info" as const, title: "Your session ended.", body: "Sign in again to continue." }
    : params.get("oidc") === "failed"
      ? {
          tone: "danger" as const,
          title: "Sign-in with your identity provider didn’t finish.",
          body: "Try again, or use your Haku username and password.",
        }
      : null
  const failure = signIn.error ?? oidc.error

  return (
    <main
      className="grid min-h-dvh place-items-center bg-surface-canvas px-4 py-10"
      style={{
        backgroundImage: "radial-gradient(var(--haku-border-default) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      <div className="w-full max-w-[400px] sm:rounded-dialog sm:border sm:border-border-default sm:bg-surface-overlay sm:p-8 sm:shadow-overlay">
        <HakuLogo />
        <h1 className="mt-6 text-studio-title text-text-primary">Sign in to Haku</h1>
        <p className="mt-3 text-text-secondary">
          {oidcAvailable ? "Use your Haku account or your identity provider." : "Use your Haku account."}
        </p>

        {notice || failure ? (
          <Alert variant={failure ? "danger" : notice!.tone} className="mt-6" role={failure ? "alert" : "status"}>
            <Icon icon={failure || notice!.tone === "danger" ? Alert02Icon : InformationCircleIcon} />
            {failure ? (
              <AlertTitle>{problemMessage(failure, "sign-in")}</AlertTitle>
            ) : (
              <>
                <AlertTitle>{notice!.title}</AlertTitle>
                <AlertDescription>{notice!.body}</AlertDescription>
              </>
            )}
          </Alert>
        ) : null}

        <form className="mt-6 grid gap-5" onSubmit={submit} noValidate>
          <Field data-invalid={show("username") ? true : undefined}>
            <FieldLabel htmlFor="sign-in-username">Username</FieldLabel>
            <Input
              ref={usernameRef}
              id="sign-in-username"
              name="username"
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={64}
              value={username}
              aria-invalid={show("username") ? true : undefined}
              aria-describedby={show("username") ? "sign-in-username-error" : "sign-in-username-hint"}
              onChange={event => setUsername(event.target.value)}
              onBlur={() => setTouched(t => ({ ...t, username: true }))}
            />
            {show("username") ? (
              <FieldError id="sign-in-username-error">{errors.username}</FieldError>
            ) : (
              <FieldDescription id="sign-in-username-hint">Your Haku username.</FieldDescription>
            )}
          </Field>
          <Field data-invalid={show("password") ? true : undefined}>
            <FieldLabel htmlFor="sign-in-password">Password</FieldLabel>
            <SecretInput
              ref={passwordRef}
              id="sign-in-password"
              name="password"
              autoComplete="current-password"
              maxLength={256}
              value={password}
              aria-invalid={show("password") ? true : undefined}
              aria-describedby={show("password") ? "sign-in-password-error" : undefined}
              onChange={event => setPassword(event.target.value)}
              onBlur={() => setTouched(t => ({ ...t, password: true }))}
            />
            {show("password") ? <FieldError id="sign-in-password-error">{errors.password}</FieldError> : null}
          </Field>
          <Button type="submit" className="w-full" loading={signIn.isPending}>
            Sign in
          </Button>
        </form>

        {oidcAvailable ? (
          <>
            <Separator className="my-5" />
            <Button variant="secondary" className="w-full" loading={oidc.isPending} onClick={() => oidc.mutate()}>
              Continue with OpenID Connect
            </Button>
          </>
        ) : null}
      </div>
    </main>
  )
}
