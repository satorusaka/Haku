import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, SignOutIcon, ArrowsClockwiseIcon } from "@phosphor-icons/react"
import { useId, useRef, useState, type FormEvent } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState, useHousehold } from "@/api/queries"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { HouseholdDialog } from "@/features/displays/household-dialog"
import { LiveShell } from "@/features/live-shell"
import { lastSeenLabel } from "@/lib/display-profile"
import { useSession } from "@/session/session"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"

const sessionKey = ["account", "sessions"] as const
type AccountSession = Awaited<ReturnType<typeof studioApi.sessions>>[number]
type SecurityAction = "password" | "link" | "unlink"
type Action = { kind: SecurityAction } | { kind: "session"; session: AccountSession }
const security = {
  password: { title: "Change password", description: "Changing your password signs you out of every browser." },
  link: { title: "Link OpenID Connect", description: "Confirm your local password, then choose your account at the identity provider." },
  unlink: { title: "Unlink OpenID Connect", description: "Haku signs you out of all browsers. You can sign in again with your local password." },
}

export default function AccountSettings() {
  const { account } = useSession()
  const auth = useAuthState()
  const [params] = useSearchParams()
  const client = useQueryClient()
  const navigate = useNavigate()
  const phone = useMediaQuery("(width < 768px)")
  const sessions = useQuery({ queryKey: sessionKey, queryFn: ({ signal }) => studioApi.sessions(signal) })
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const trigger = useRef<HTMLButtonElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const linked = auth.data?.account?.oidcLinked ?? false
  const owner = account.role === "owner"
  const household = useHousehold()
  const [householdOpen, setHouseholdOpen] = useState(false)

  function show(next: Action, button: HTMLButtonElement) {
    trigger.current = button
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  function signedOut(message: string) {
    client.clear()
    navigate("/sign-in", { replace: true, state: { from: "/account", accountNotice: message } })
  }

  const overlay = {
    open, setOpen, phone, onDismissed: () => setAction(null),
    finalFocus: () => trigger.current?.isConnected ? trigger.current : heading.current,
  }
  return <LiveShell title="Account settings" section="account">
    <PageHeader title="Account settings" description={`${account.username} · ${account.role === "owner" ? "Owner" : "Editor"}`} />
    <div className="grid max-w-4xl gap-6 px-4 pb-8 sm:px-6 lg:px-10">
      {params.get("oidc") === "linked" && linked && <Alert variant="success" role="status">OpenID Connect linked.</Alert>}
      {params.get("oidc") === "failed" && <Alert variant="error">Haku couldn’t link OpenID Connect. Try again.</Alert>}
      <DetailSection title="Sign-in methods" compact={phone}>
        <dl>
          <DetailRow label="Local password">
            <Button variant="outline" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal py-1 text-start sm:h-auto sm:min-h-7"
              onClick={event => show({ kind: "password" }, event.currentTarget)}>Change password…</Button>
          </DetailRow>
          <DetailRow label="OpenID Connect">
            <span className="me-2 text-sm">{linked ? "Linked" : auth.data?.oidcAvailable ? "Not linked" : "Unavailable"}</span>
            {(linked || auth.data?.oidcAvailable) && <Button variant={linked ? "destructive-outline" : "outline"} size="sm"
              className="h-auto min-h-8 max-w-full whitespace-normal py-1 text-start sm:h-auto sm:min-h-7"
              onClick={event => show({ kind: linked ? "unlink" : "link" }, event.currentTarget)}>
              {linked ? "Unlink OpenID Connect…" : "Link OpenID Connect…"}
            </Button>}
          </DetailRow>
        </dl>
      </DetailSection>
      {owner && <DetailSection title="Household" compact={phone}>
        <dl>
          <DetailRow label="Location">
            <span className="me-2 text-sm">{household.data?.location?.label ?? "Not set"}</span>
            <Button variant="outline" size="sm" disabled={!household.data} onClick={() => setHouseholdOpen(true)}>
              {household.data?.location ? "Change…" : "Set location…"}
            </Button>
          </DetailRow>
          <DetailRow label="Time zone" mono>{household.data?.timeZone ?? "—"}</DetailRow>
        </dl>
        <p className="px-4 py-3 text-xs text-haku-secondary">Displays set to Automatic turn light at sunrise and dark at sunset here.</p>
      </DetailSection>}
      <section aria-labelledby="account-sessions">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          <h2 id="account-sessions" ref={heading} tabIndex={-1} className="font-medium outline-none">Browser sessions</h2>
          <Button variant="outline" size="sm" loading={sessions.isFetching}
            onClick={() => void sessions.refetch()}><StudioIcon icon={ArrowsClockwiseIcon} />Refresh sessions</Button>
        </div>
        <p role="status" className={notice ? "pb-2 text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
        {sessions.isPending ? <p role="status" className="text-sm text-haku-secondary">Loading sessions…</p> :
          sessions.isError ? <Alert variant="error">{problemMessage(sessions.error)}</Alert> :
          sessions.data.length ? <ul aria-label="Browser sessions" className="divide-y rounded-lg border border-haku-divider-subtle">
            {sessions.data.map(session => <li key={session.id}
              className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center justify-items-start gap-x-3 gap-y-2 px-3 py-2 text-sm sm:flex sm:flex-wrap sm:gap-3">
              <div className="col-span-2 min-w-0 sm:flex-1">
                <p>Signed in {lastSeenLabel(session.createdAt)}</p>
                <p className="text-xs text-haku-secondary">Expires {lastSeenLabel(session.expiresAt)}</p>
              </div>
              {session.current && <StatusBadge tone="positive">Current session</StatusBadge>}
              <Button variant="destructive-outline" size="sm" className="col-start-2 justify-self-end sm:ms-auto"
                aria-label={session.current ? "Sign out this session" : `Revoke session ${session.id.slice(0, 8)}`}
                onClick={event => show({ kind: "session", session }, event.currentTarget)}>
                <StudioIcon icon={SignOutIcon} />{session.current ? "Sign out" : "Revoke"}
              </Button>
            </li>)}
          </ul> : <p className="text-sm text-haku-secondary">No active sessions found.</p>}
      </section>
    </div>
    {action?.kind === "session" && <RevokeSession {...overlay} session={action.session}
      onDone={() => {
        if (action.session.current) signedOut("You signed out of this browser.")
        else { setNotice("Browser session revoked."); setOpen(false) }
      }} />}
    {owner && <HouseholdDialog household={household.data} open={householdOpen} onOpenChange={setHouseholdOpen} />}
    {action && action.kind !== "session" && <SecurityDialog {...overlay} action={action.kind} onSignOut={signedOut} />}
  </LiveShell>
}

type SettingsOverlay = {
  open: boolean
  setOpen: (open: boolean) => void
  phone: boolean
  onDismissed: () => void
  finalFocus: () => HTMLElement | null
}

function RevokeSession({ session, open, setOpen, phone, onDismissed, finalFocus, onDone }: SettingsOverlay & {
  session: AccountSession
  onDone: () => void
}) {
  const client = useQueryClient()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const change = useMutation({
    mutationFn: () => studioApi.revokeSession(session.id),
    onSuccess: async () => {
      if (!session.current) {
        await client.cancelQueries({ queryKey: sessionKey })
        client.setQueryData<AccountSession[]>(sessionKey, current => current?.filter(row => row.id !== session.id))
        void client.invalidateQueries({ queryKey: sessionKey })
      }
      onDone()
    },
    onSettled: () => { pending.current = false },
  })
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} initialFocus={cancel} finalFocus={finalFocus}
    title={session.current ? "Sign out this browser?" : "Revoke this browser session?"}
    description={session.current ? "You’ll need to sign in again to use Studio here." :
      `The browser that signed in on ${lastSeenLabel(session.createdAt)} will lose access.`}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button variant="destructive-outline" loading={change.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        change.mutate()
      }}>{session.current ? "Sign out" : "Revoke session"}</Button>
    </>}>
    {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
  </ResponsiveOverlay>
}

function SecurityDialog({ action, open, setOpen, phone, onDismissed, finalFocus, onSignOut }: SettingsOverlay & {
  action: SecurityAction
  onSignOut: (message: string) => void
}) {
  const formId = useId()
  const passwordInput = useRef<HTMLInputElement>(null)
  const newInput = useRef<HTMLInputElement>(null)
  const confirmInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [password, setPassword] = useState("")
  const [next, setNext] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const detail = security[action]
  const change = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      if (action === "link") return studioApi.linkOidc(password)
      if (action === "unlink") await studioApi.unlinkOidc(password)
      if (action === "password") await studioApi.changePassword(password, next)
    },
    onSuccess: result => {
      if (result) window.location.assign(result.redirectUrl)
      else onSignOut(action === "password" ? "Password changed. Sign in with your new password." : "OpenID Connect unlinked. Sign in with your local password.")
    },
    onError: () => { pending.current = false },
  })
  const busy = change.isPending || change.isSuccess

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!password) return passwordInput.current?.focus()
    if (action === "password" && next.length < 12) return newInput.current?.focus()
    if (action === "password" && next !== confirmation) return confirmInput.current?.focus()
    pending.current = true
    change.mutate()
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={value => { if (!pending.current) setOpen(value) }}
    onOpenChangeComplete={value => { if (!value) onDismissed() }} initialFocus={phone ? undefined : passwordInput} finalFocus={finalFocus}
    title={detail.title} description={detail.description}
    footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      <Button type="submit" form={formId} loading={busy} variant={action === "unlink" ? "destructive-outline" : "jade"}>
        {action === "link" ? <>Continue to provider<StudioIcon icon={ArrowRightIcon} /></> : detail.title}
      </Button>
    </>}>
    <form id={formId} className="grid gap-4" onSubmit={submit} noValidate>
      <Field invalid={submitted && !password}>
        <FieldLabel>Current password</FieldLabel>
        <Input ref={passwordInput} value={password} onChange={event => { setPassword(event.target.value); change.reset() }}
          type="password" autoComplete="current-password" maxLength={256} disabled={busy} required />
        {submitted && !password && <FieldError match>Enter your current password.</FieldError>}
      </Field>
      {action === "password" && <>
        <Field invalid={submitted && next.length < 12}>
          <FieldLabel>New password</FieldLabel>
          <Input ref={newInput} value={next} onChange={event => setNext(event.target.value)}
            type="password" autoComplete="new-password" maxLength={256} disabled={busy} required />
          {submitted && next.length < 12 ? <FieldError match>Use at least 12 characters.</FieldError> :
            <FieldDescription>At least 12 characters.</FieldDescription>}
        </Field>
        <Field invalid={submitted && next !== confirmation}>
          <FieldLabel>Confirm new password</FieldLabel>
          <Input ref={confirmInput} value={confirmation} onChange={event => setConfirmation(event.target.value)}
            type="password" autoComplete="new-password" maxLength={256} disabled={busy} required />
          {submitted && next !== confirmation && <FieldError match>The new passwords must match.</FieldError>}
        </Field>
      </>}
      {change.isError && <Alert variant="error">{problemMessage(change.error, "current-password")}</Alert>}
    </form>
  </ResponsiveOverlay>
}
