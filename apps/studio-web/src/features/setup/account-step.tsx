import { RequestError } from "@haku/browser"
import { ArrowRight02Icon, CheckmarkCircle02Icon, Link01Icon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { useNavigate } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { HttpsGuide } from "@/components/haku/https-guide"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { SetupLayout, SetupRow, setupCard } from "./setup-layout"
import { Hello, Wall } from "./wall"

const validCode = (code: string) => /^[A-Za-z0-9_-]{43}$/.test(code)
/** The code in the link the server logs, `/studio/setup#code=…`. */
const linkedCode = () => {
  const code = new URLSearchParams(window.location.hash.slice(1)).get("code") ?? ""
  return validCode(code) ? code : ""
}

/** The household's time zone and formats as this browser has them, for the Owner to check in the next step. */
export function browserHousehold() {
  const locale = navigator.language
  let region: string | undefined
  try { region = new Intl.Locale(locale).maximize().region } catch { /* Not a locale Intl knows: formats stay automatic. */ }
  return {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    formats: { locale: region ? locale : null, hourCycle: "auto" as const, units: region && ["US", "LR", "MM"].includes(region) ? "imperial" as const : "metric" as const, weekStart: "auto" as const },
  }
}

/** First step: the one-time code from the server log creates the household's Owner. */
export function AccountStep({ oidcAvailable, encrypted }: { oidcAvailable: boolean; encrypted: boolean }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const formId = useId()
  const [linked] = useState(linkedCode)
  const [code, setCode] = useState(linked)
  const [typing, setTyping] = useState(!linked)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [shown, setShown] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const codeInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const codeOk = validCode(code.trim())
  const nameOk = Boolean(username.trim()) && !/\p{Cc}/u.test(username.trim())
  const passwordOk = password.length >= 12

  // The code stays out of the address bar and the browser's history once it has been read.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
  }, [])

  const create = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      const account = await studioApi.bootstrapOwner(code.trim(), username.trim(), password)
      // A guess the next step shows; without it the household simply stays on Automatic.
      const guess = browserHousehold()
      await studioApi.setHouseholdTimeZone(guess.timeZone).then(() => studioApi.setHouseholdFormats(guess.formats)).catch(() => undefined)
      return account
    },
    onSuccess: async account => {
      await client.cancelQueries()
      client.clear()
      client.setQueryData(keys.auth, { bootstrapRequired: false, setupOpen: true, oidcAvailable, oidcOnly: false, encrypted, account })
      navigate("/setup/household", { replace: true })
    },
    onError: error => {
      // Someone finished this step first: show the normal sign-in page.
      if (error instanceof RequestError && error.problem.code === "OWNER_EXISTS") void client.invalidateQueries({ queryKey: keys.auth })
      if (error instanceof RequestError && error.problem.code === "INVALID_SETUP") setTyping(true)
    },
    onSettled: () => { pending.current = false },
  })
  const print = useMutation({ mutationFn: studioApi.printSetupCode, onSuccess: () => { create.reset(); setCode(""); setSubmitted(false) } })
  const refused = create.error instanceof RequestError && create.error.problem.code === "INVALID_SETUP"
  useEffect(() => { if (refused) codeInput.current?.focus() }, [refused])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!codeOk) return codeInput.current?.focus()
    if (!nameOk) return nameInput.current?.focus()
    if (!passwordOk) return passwordInput.current?.focus()
    pending.current = true
    create.mutate()
  }

  return <SetupLayout step="account" title="Welcome to Haku" note="Create the owner account. Setup takes about 5 minutes."
    screen={<Wall><Hello name={username.trim()} /></Wall>}
    actions={<Button className="ms-auto" variant="jade" type="submit" form={formId} loading={create.isPending}>Create account<StudioIcon icon={ArrowRight02Icon} /></Button>}>
    <form id={formId} className="grid gap-5" onSubmit={submit} noValidate>
      {!typing ? <div className={setupCard}>
        <SetupRow icon={<StudioIcon icon={Link01Icon} />} title="Setup code" note="Filled in from your server’s link">
          <StudioIcon icon={CheckmarkCircle02Icon} size={18} className="shrink-0 text-haku-positive" />
          <Button variant="ghost" size="sm" onClick={() => setTyping(true)}>Change</Button>
        </SetupRow>
      </div> : <Field invalid={refused || (submitted && !codeOk)}>
        <FieldLabel>Setup code</FieldLabel>
        <Input ref={codeInput} value={code} onChange={event => { setCode(event.target.value); if (create.isError) create.reset() }}
          autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={64} disabled={create.isPending} required />
        {refused ? <FieldError match role="alert">{problemMessage(create.error)}</FieldError>
          : submitted && !codeOk ? <FieldError match>Enter the 43-character code from the server log.</FieldError>
          : <FieldDescription>{print.isSuccess ? "A code that works is in the server log." : <>In the server log: <code>docker compose logs haku</code></>}</FieldDescription>}
        <Button variant="link" size="sm" className="h-auto justify-self-start px-0" loading={print.isPending} onClick={() => print.mutate()}>Print a new code</Button>
        {print.isError && <p role="alert" className="text-xs text-destructive-foreground">{problemMessage(print.error)}</p>}
      </Field>}
      <Field invalid={submitted && !nameOk}>
        <FieldLabel>Username</FieldLabel>
        <Input ref={nameInput} value={username} onChange={event => setUsername(event.target.value)} autoComplete="username"
          autoCapitalize="off" spellCheck={false} maxLength={64} disabled={create.isPending} required />
        {submitted && !nameOk && <FieldError match>Enter a valid username.</FieldError>}
      </Field>
      <Field invalid={submitted && !passwordOk}>
        <FieldLabel>Password</FieldLabel>
        <InputGroup>
          <InputGroupInput ref={passwordInput} type={shown ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)}
            autoComplete="new-password" autoCapitalize="off" spellCheck={false} maxLength={256} disabled={create.isPending} required />
          <InputGroupAddon align="inline-end">
            <Button type="button" variant="ghost" size="icon-xs" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
              <StudioIcon icon={shown ? ViewOffSlashIcon : ViewIcon} aria-hidden />
            </Button>
          </InputGroupAddon>
        </InputGroup>
        {submitted && !passwordOk ? <FieldError match>Use at least 12 characters.</FieldError> : <FieldDescription>At least 12 characters.{!encrypted && <> This connection isn’t encrypted, so use one you don’t use elsewhere. <HttpsGuide /></>}</FieldDescription>}
      </Field>
      {create.isError && !refused && <Alert variant="error">{problemMessage(create.error)}</Alert>}
    </form>
  </SetupLayout>
}
