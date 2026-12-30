import { ReloadIcon, ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { RequestError } from "@haku/browser"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useAuthState } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { dotted } from "@/components/haku/dotted"
import { cn } from "@/lib/utils"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardPanel } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Brand } from "@/shell/app-shell"
import { usePageTitle } from "@/hooks/use-page-title"
import { AuthMessage, AuthWait } from "./auth-gate"

export default function JoinStudio() {
  const auth = useAuthState()
  const { hash } = useLocation()
  const invitationCode = new URLSearchParams(hash.slice(1)).get("invite")
  if (auth.isPending) return <AuthWait />
  if (auth.isError) return <AuthMessage title="Couldn’t reach Haku">
    <p>{problemMessage(auth.error)}</p><Button variant="outline" onClick={() => void auth.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
  </AuthMessage>
  if (auth.data.account) {
    if (invitationCode === null) return <Navigate to="/spaces" replace />
    return <AuthMessage title="You’re already signed in">
      <p>Open the invitation link in a browser where you’re signed out of Studio to create an Editor account.</p>
      <Button variant="outline" render={<Link to="/spaces" replace />}>Back to Spaces<StudioIcon icon={ArrowLeft02Icon} /></Button>
    </AuthMessage>
  }
  if (auth.data.bootstrapRequired) return <Navigate to="/setup" replace />

  return <JoinForm key={hash} initialCode={invitationCode ?? ""}
    oidcAvailable={auth.data.oidcAvailable} oidcOnly={auth.data.oidcOnly} encrypted={auth.data.encrypted} />
}

function JoinForm({ initialCode, oidcAvailable, oidcOnly, encrypted }: { initialCode: string; oidcAvailable: boolean; oidcOnly: boolean; encrypted: boolean }) {
  usePageTitle("Join")
  const client = useQueryClient()
  const navigate = useNavigate()
  const [code, setCode] = useState(initialCode)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const codeInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const confirmationInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const validCode = /^[A-Za-z0-9_-]{43}$/.test(code.trim())
  const validName = Boolean(username.trim()) && !/\p{Cc}/u.test(username.trim())
  const validPassword = password.length >= 12
  const passwordsMatch = confirmation === password
  const join = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.redeemInvitation(code.trim(), username.trim(), password),
    onSuccess: async account => {
      // Without the link this account can't sign in again, so link it while the password is at hand. If the provider is
      // away, Account settings can still do it during this session.
      const link = oidcOnly ? await studioApi.linkOidc(password).catch(() => null) : null
      if (link) return window.location.assign(link.redirectUrl)
      await client.cancelQueries()
      client.clear()
      client.setQueryData(keys.auth, { bootstrapRequired: false, setupOpen: false, oidcAvailable, oidcOnly, encrypted, account })
      navigate("/spaces", { replace: true })
    },
    onSettled: () => { pending.current = false },
  })

  const problemCode = join.error instanceof RequestError ? join.error.problem.code : undefined
  const invitationProblem = problemCode === "SPACE_UNAVAILABLE"
    ? "An assigned Space is no longer available. Ask the Owner for a new invitation."
    : problemCode === "INVALID_INVITATION" ? problemMessage(join.error) : undefined
  const usernameProblem = problemCode === "USERNAME_IN_USE" ? problemMessage(join.error) : undefined

  useEffect(() => {
    if (invitationProblem) codeInput.current?.focus()
    else if (usernameProblem) nameInput.current?.focus()
  }, [invitationProblem, usernameProblem])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!validCode) return codeInput.current?.focus()
    if (!validName) return nameInput.current?.focus()
    if (!validPassword) return passwordInput.current?.focus()
    if (!passwordsMatch) return confirmationInput.current?.focus()
    pending.current = true
    join.mutate()
  }

  return <main className={cn("grid min-h-dvh place-items-center px-4 py-8", dotted)}>
    <Card className="w-full max-w-[400px]">
      <CardHeader className="gap-4 px-6 pt-6 sm:px-8 sm:pt-8">
        <Brand label="Haku" />
        <h1 className="text-2xl font-normal">Join Haku Studio</h1>
        <p className="text-sm text-muted-foreground">Create your Editor account with the Owner’s invitation.</p>
      </CardHeader>
      <CardPanel className="px-6 pb-6 sm:px-8 sm:pb-8">
        <form className="grid gap-5" onSubmit={submit} noValidate>
          <Field invalid={Boolean(invitationProblem) || (submitted && !validCode)}>
            <FieldLabel>Invitation code</FieldLabel>
            <Input ref={codeInput} value={code} onChange={event => {
              setCode(event.target.value)
              if (invitationProblem) join.reset()
            }} autoComplete="off"
              autoCapitalize="off" spellCheck={false} maxLength={64} disabled={join.isPending} required />
            {invitationProblem ? <FieldError match role="alert">{invitationProblem}</FieldError> :
              submitted && !validCode && <FieldError match>Enter the invitation code from the Owner.</FieldError>}
          </Field>
          <Field invalid={Boolean(usernameProblem) || (submitted && !validName)}>
            <FieldLabel>Username</FieldLabel>
            <Input ref={nameInput} value={username} onChange={event => {
              setUsername(event.target.value)
              if (usernameProblem) join.reset()
            }} autoComplete="username"
              autoCapitalize="off" spellCheck={false} maxLength={64} disabled={join.isPending} required />
            {usernameProblem ? <FieldError match role="alert">{usernameProblem}</FieldError> :
              submitted && !validName && <FieldError match>Enter a valid username.</FieldError>}
          </Field>
          <Field invalid={submitted && !validPassword}>
            <FieldLabel>Password</FieldLabel>
            <Input ref={passwordInput} value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password"
              type="password" maxLength={256} disabled={join.isPending} required />
            {submitted && !validPassword ? <FieldError match>Use at least 12 characters.</FieldError> :
              <FieldDescription>At least 12 characters.</FieldDescription>}
          </Field>
          <Field invalid={submitted && validPassword && !passwordsMatch}>
            <FieldLabel>Confirm password</FieldLabel>
            <Input ref={confirmationInput} value={confirmation} onChange={event => setConfirmation(event.target.value)}
              autoComplete="new-password" type="password" maxLength={256} disabled={join.isPending} required />
            {submitted && validPassword && !passwordsMatch && <FieldError match>Passwords must match.</FieldError>}
          </Field>
          {join.isError && !invitationProblem && !usernameProblem && <Alert variant="error">{problemMessage(join.error)}</Alert>}
          <Button type="submit" variant="jade" loading={join.isPending}>Join Studio</Button>
        </form>
        <Link className="mt-5 inline-block text-sm underline underline-offset-4" to="/sign-in">Back to sign in</Link>
      </CardPanel>
    </Card>
  </main>
}
