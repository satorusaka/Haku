import { RequestError } from "@haku/browser"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { useNavigate } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardPanel } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Brand } from "@/shell/app-shell"

/** First-run form: the one-time code from the server log creates the household's Owner. */
export function OwnerSetup({ oidcAvailable }: { oidcAvailable: boolean }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [code, setCode] = useState("")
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
  const setup = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.bootstrapOwner(code.trim(), username.trim(), password),
    onSuccess: async account => {
      await client.cancelQueries()
      client.clear()
      client.setQueryData(keys.auth, { bootstrapRequired: false, oidcAvailable, account })
      navigate("/overview", { replace: true })
    },
    onError: error => {
      // Someone finished setup first: show the normal sign-in page.
      if (error instanceof RequestError && error.problem.code === "OWNER_EXISTS") void client.invalidateQueries({ queryKey: keys.auth })
    },
    onSettled: () => { pending.current = false },
  })

  const codeProblem = setup.error instanceof RequestError && setup.error.problem.code === "INVALID_SETUP"
    ? problemMessage(setup.error) : undefined

  useEffect(() => {
    if (codeProblem) codeInput.current?.focus()
  }, [codeProblem])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!validCode) return codeInput.current?.focus()
    if (!validName) return nameInput.current?.focus()
    if (!validPassword) return passwordInput.current?.focus()
    if (!passwordsMatch) return confirmationInput.current?.focus()
    pending.current = true
    setup.mutate()
  }

  return <main className="grid min-h-dvh place-items-center bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px] px-4 py-8">
    <Card className="w-full max-w-[400px]">
      <CardHeader className="gap-4 px-6 pt-6 sm:px-8 sm:pt-8">
        <Brand label="Haku" />
        <h1 className="text-2xl font-normal">Set up Haku</h1>
        <p className="text-sm text-muted-foreground">Create the Owner account for this household. The Owner manages displays, integrations and people.</p>
      </CardHeader>
      <CardPanel className="px-6 pb-6 sm:px-8 sm:pb-8">
        <form className="grid gap-5" onSubmit={submit} noValidate>
          <Field invalid={Boolean(codeProblem) || (submitted && !validCode)}>
            <FieldLabel>Setup code</FieldLabel>
            <Input ref={codeInput} value={code} onChange={event => {
              setCode(event.target.value)
              if (codeProblem) setup.reset()
            }} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={64} disabled={setup.isPending} required />
            {codeProblem ? <FieldError match role="alert">{codeProblem}</FieldError> :
              submitted && !validCode ? <FieldError match>Enter the 43-character code from the server log.</FieldError> :
              <FieldDescription>Haku prints it in its log when it starts, for example with <code>docker compose logs haku</code>. It works for 10 minutes.</FieldDescription>}
          </Field>
          <Field invalid={submitted && !validName}>
            <FieldLabel>Username</FieldLabel>
            <Input ref={nameInput} value={username} onChange={event => setUsername(event.target.value)} autoComplete="username"
              autoCapitalize="off" spellCheck={false} maxLength={64} disabled={setup.isPending} required />
            {submitted && !validName && <FieldError match>Enter a valid username.</FieldError>}
          </Field>
          <Field invalid={submitted && !validPassword}>
            <FieldLabel>Password</FieldLabel>
            <Input ref={passwordInput} value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password"
              type="password" maxLength={256} disabled={setup.isPending} required />
            {submitted && !validPassword ? <FieldError match>Use at least 12 characters.</FieldError> :
              <FieldDescription>At least 12 characters.</FieldDescription>}
          </Field>
          <Field invalid={submitted && validPassword && !passwordsMatch}>
            <FieldLabel>Confirm password</FieldLabel>
            <Input ref={confirmationInput} value={confirmation} onChange={event => setConfirmation(event.target.value)}
              autoComplete="new-password" type="password" maxLength={256} disabled={setup.isPending} required />
            {submitted && validPassword && !passwordsMatch && <FieldError match>Passwords must match.</FieldError>}
          </Field>
          {setup.isError && !codeProblem && <Alert variant="error">{problemMessage(setup.error)}</Alert>}
          <Button type="submit" variant="jade" loading={setup.isPending}>Create Owner</Button>
        </form>
      </CardPanel>
    </Card>
  </main>
}
