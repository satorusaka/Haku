import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Field, FieldLabel } from "@/components/ui/field"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { studioApi, type Integration, type IntegrationRuntime } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { useMediaQuery } from "@/shell/use-media-query"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { bytes } from "@/features/extensions/runtime-permissions"
import { StatusBadge } from "@/shell/status-badge"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { integrationKeys } from "./data"
import { useIntegrationConnection } from "./integration-connection"
import { lastContact } from "./integration-state"

/** A connection runs extension code on this server when its endpoint is haku-runtime://… (ADR-041). */
export const runtimeEndpoint = (endpoint: string | undefined) => Boolean(endpoint?.startsWith("haku-runtime://"))

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`
const time = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" })
const shownLogLines = 12

/**
 * "Extension code" (HAK-207): what the module running for this connection is doing, refreshed every 10 seconds while
 * the page is open. Owner-only. Log lines are the module's own and Haku's errors; secrets never reach them.
 */
export function RuntimeStatusSection({ integration, compact }: { integration: Integration; compact: boolean }) {
  const connection = useIntegrationConnection(integration)
  const runtime = runtimeEndpoint(connection.data?.endpoint)
  const status = useQuery({
    queryKey: integrationKeys.runtime(integration.id),
    queryFn: ({ signal }) => studioApi.integrationRuntime(integration.id, signal),
    enabled: runtime,
    refetchInterval: 10_000,
  })
  if (!runtime) return null
  return <DetailSection title="Extension code" compact={compact}>
    {status.data ? <RuntimeRows status={status.data} enabled={integration.enabled}
      location={<>
        {status.data.oauth && <SignInRow integration={integration} oauth={status.data.oauth} />}
        <LocationRow integration={integration} location={status.data.location} />
        <CertificateRows integration={integration} status={status.data} />
      </>} /> : <dl><DetailRow label="State">{status.isError ? "Unavailable" : "Loading…"}</DetailRow></dl>}
    <p className="px-4 py-3 text-sm text-haku-secondary">
      This connection runs its extension’s code on your Haku server, inside a sandbox. To stop it, disable the connection.
    </p>
  </DetailSection>
}

function RuntimeRows({ status, enabled, location }: { status: IntegrationRuntime; enabled: boolean; location: ReactNode }) {
  if (!status.running) return <>
    <dl><DetailRow label="State"><StatusBadge>{enabled ? "Not running" : "Stopped"}</StatusBadge></DetailRow></dl>
    {location}
  </>
  const calls = status.calls.catalog + status.calls.refresh + status.calls.invoke + status.calls.message
  const refused = Object.entries(status.refusedBy).sort((first, second) => second[1] - first[1])
  const problems = [
    status.failedCalls ? plural(status.failedCalls, "failed call") : "",
    status.budgetHits ? `${plural(status.budgetHits, "call")} over a time or size limit` : "",
    status.droppedMessages ? plural(status.droppedMessages, "dropped message") : "",
  ].filter(Boolean)
  const logs = status.logs.slice(-shownLogLines).reverse()
  return <>
    <dl>
      <DetailRow label="State"><StatusBadge tone={status.failedCalls ? "warning" : "positive"}>Running</StatusBadge></DetailRow>
      <DetailRow label="Started">{lastContact(status.startedAt)}</DetailRow>
      <DetailRow label="Last refresh">{status.lastRefreshAt ? lastContact(status.lastRefreshAt) : "Not yet"}</DetailRow>
      <DetailRow label="Calls">{problems.length ? `${calls.toLocaleString()} · ${problems.join(" · ")}` : `${calls.toLocaleString()} · no errors`}</DetailRow>
      <DetailRow label="Requests">
        {`${status.requests.toLocaleString()} · ${bytes(status.bytesIn)} received`}
        {status.refused ? <span className="text-haku-secondary">{` · ${status.refused.toLocaleString()} refused`}</span> : null}
      </DetailRow>
      {refused.length > 0 && <DetailRow label="Refused hosts" mono>
        {refused.slice(0, 6).map(([host, count]) => `${host} (${count})`).join(", ")}{refused.length > 6 ? `, ${refused.length - 6} more` : ""}
      </DetailRow>}
      {status.openConnections > 0 && <DetailRow label="Live connections">{status.openConnections}</DetailRow>}
      <DetailRow label="Memory">{status.memory ? bytes(status.memory.rss) : "Unavailable"}</DetailRow>
    </dl>
    {location}
    <div className="border-t border-haku-divider-subtle px-4 pt-3">
      <h3 className="text-sm text-haku-primary">Recent log</h3>
      {logs.length ? <ol aria-label="Recent log, newest first" className="mt-2 max-h-64 overflow-y-auto font-mono text-xs leading-5">
        {logs.map((line, index) => <li key={`${line.at}-${index}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-2 py-0.5">
          <time dateTime={line.at} className="text-haku-tertiary">{time.format(new Date(line.at))}</time>
          <span className={"w-10 " + (line.level === "error" ? "text-destructive-foreground" : line.level === "warn" ? "text-warning-foreground" : "text-haku-tertiary")}>{line.level}</span>
          <span className="wrap-anywhere text-haku-secondary">{line.message}</span>
        </li>)}
      </ol> : <p className="mt-1 text-sm text-haku-secondary">Nothing logged since it started.</p>}
    </div>
  </>
}

/**
 * A module that asks for the precise household location can be given an approximate one, about 1 km, instead
 * (ADR-041). It restarts so the change applies. Modules that ask for less have nothing to lower.
 */
function LocationRow({ integration, location }: { integration: Integration; location: IntegrationRuntime["location"] }) {
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: (approximate: boolean) => studioApi.setIntegrationRuntimeLocation(integration.id, approximate),
    onSuccess: next => {
      client.setQueryData<IntegrationRuntime>(integrationKeys.runtime(integration.id), current => current && { ...current, location: next })
      void client.invalidateQueries({ queryKey: integrationKeys.runtime(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
    },
  })
  const label = { none: "Not used", coarse: "Approximate, about 1 km", precise: location.approximate ? "Approximate, about 1 km" : "Precise" }[location.asked]
  return <div className="border-t border-haku-divider-subtle">
    <dl className="[&>div]:border-b-0"><DetailRow label="Location">{label}</DetailRow></dl>
    {location.asked === "precise" && <div className="px-4 py-3">
      <Field>
        <FieldLabel className="flex w-full items-center justify-between gap-3 font-normal text-haku-primary">
          Use approximate location
          <Switch checked={location.approximate} disabled={change.isPending} onCheckedChange={checked => change.mutate(checked)} />
        </FieldLabel>
      </Field>
      <p className="mt-1 text-sm text-haku-secondary">{location.approximate
        ? "The extension gets your home’s location rounded to about 1 km. Turn this off to give it the exact location it asks for."
        : "The extension asked for your home’s exact location. Turn this on to give it one rounded to about 1 km. It restarts to apply the change."}</p>
      {change.isError && <p role="alert" className="mt-1 text-sm text-destructive-foreground">{problemMessage(change.error)}</p>}
    </div>}
  </div>
}

const shortFingerprint = (fingerprint: string) => `${fingerprint.slice(0, 11)}…${fingerprint.slice(-11)}`
const hostOf = (origin: string) => origin.replace(/^https:\/\//, "")

/**
 * Local devices with self-signed certificates (ADR-041, HAK-207). Haku refuses a certificate it can't verify and lists
 * it here; the Owner checks the fingerprint against the device and trusts it for this connection. The module only ever
 * reaches devices at the address the Owner typed, so trusting one can't open anything else.
 */
function CertificateRows({ integration, status }: { integration: Integration; status: IntegrationRuntime }) {
  const client = useQueryClient()
  const phone = useMediaQuery("(width < 768px)")
  const [confirming, setConfirming] = useState<{ origin: string; fingerprint: string } | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const change = useMutation({
    mutationFn: ({ origin, fingerprint }: { origin: string; fingerprint: string | null }) =>
      studioApi.setIntegrationRuntimeCertificate(integration.id, origin, fingerprint),
    onSuccess: () => {
      setOpen(false)
      void client.invalidateQueries({ queryKey: integrationKeys.runtime(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
    },
  })
  const untrusted = status.running ? status.untrustedCertificates : []
  if (!untrusted.length && !status.trustedCertificates.length) return null
  return <div className="border-t border-haku-divider-subtle px-4 py-3">
    <h3 className="text-sm text-haku-primary">Device certificates</h3>
    <ul className="mt-2 grid gap-3">
      {untrusted.map(entry => <li key={entry.origin} className="grid gap-1">
        <p className="text-sm text-haku-secondary"><span className="font-mono text-haku-primary">{hostOf(entry.origin)}</span> uses a certificate Haku can’t verify, so the extension can’t reach it.</p>
        <p className="font-mono text-xs text-haku-tertiary">SHA-256 {shortFingerprint(entry.fingerprint)}</p>
        <div><Button variant="outline" size="sm" onClick={event => { trigger.current = event.currentTarget; setConfirming(entry); setOpen(true) }}>
          Review certificate
        </Button></div>
      </li>)}
      {status.trustedCertificates.map(entry => <li key={entry.origin} className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-sm wrap-anywhere text-haku-primary">{hostOf(entry.origin)}</p>
          <p className="font-mono text-xs text-haku-tertiary">Trusted · SHA-256 {shortFingerprint(entry.fingerprint)}</p>
        </div>
        <Button variant="ghost" size="sm" disabled={change.isPending} aria-label={`Remove trusted certificate for ${hostOf(entry.origin)}`}
          onClick={() => change.mutate({ origin: entry.origin, fingerprint: null })}>Remove</Button>
      </li>)}
    </ul>
    {change.isError && !open && <p role="alert" className="mt-2 text-sm text-destructive-foreground">{problemMessage(change.error)}</p>}
    {confirming && <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!change.isPending) setOpen(next) }}
      onOpenChangeComplete={next => { if (!next) { setConfirming(null); change.reset() } }} finalFocus={() => trigger.current}
      title={`Trust ${hostOf(confirming.origin)}?`}
      description="Only trust this certificate if it’s your device’s own. Compare the fingerprint with the one in the device’s settings or its certificate page."
      footer={<>
        <Button variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="jade" loading={change.isPending} onClick={() => change.mutate(confirming)}>Trust certificate</Button>
      </>}>
      <dl className="grid gap-1">
        <dt className="text-sm text-haku-secondary">SHA-256 fingerprint</dt>
        <dd className="font-mono text-sm leading-6 wrap-anywhere text-haku-primary">{confirming.fingerprint}</dd>
      </dl>
      <p className="mt-3 text-sm text-haku-secondary">The extension restarts and connects to this device. If the device’s certificate changes later, Haku refuses it again until you trust the new one.</p>
      {change.isError && <p role="alert" className="mt-2 text-sm text-destructive-foreground">{problemMessage(change.error)}</p>}
    </ResponsiveOverlay>}
  </div>
}

type SignIn = NonNullable<IntegrationRuntime["oauth"]>

/** What the provider's callback said, from the query Haku returns the Owner with. */
function signInOutcome(code: string | null, providerError: string | null, provider: string) {
  const detail = providerError ? ` (${providerError})` : ""
  switch (code) {
    case null: return null
    case "signed-in": return { ok: true, text: `Signed in to ${provider}. The extension restarted with your account.` }
    case "OAUTH_DENIED": return { ok: false, text: `${provider} didn’t sign you in${detail}. Try again.` }
    case "OAUTH_EXCHANGE_FAILED": return { ok: false, text: `${provider} refused the sign-in${detail}. Check the client ID and secret in this connection’s settings, and that the redirect URI below is registered in your ${provider} app.` }
    default: return { ok: false, text: "That sign-in expired or was started elsewhere. Sign in again." }
  }
}

/**
 * OAuth sign-in for extension code (HAK-212). Haku runs the sign-in and keeps the tokens; the extension only ever gets
 * the account's data through Haku. Each household registers its own app with the provider, using the redirect URI
 * shown here, and enters its client ID (and secret) in the connection's settings.
 */
function SignInRow({ integration, oauth }: { integration: Integration; oauth: SignIn }) {
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [outcome] = useState(() => signInOutcome(params.get("oauth"), params.get("providerError"), oauth.provider))
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (!params.has("oauth")) return
    setParams(current => { current.delete("oauth"); current.delete("providerError"); return current }, { replace: true })
  }, [params, setParams])
  const start = useMutation({
    mutationFn: () => studioApi.startIntegrationRuntimeOAuth(integration.id),
    onSuccess: ({ authorizeUrl }) => { window.location.assign(authorizeUrl) },
  })
  const signOut = useMutation({
    mutationFn: () => studioApi.signOutIntegrationRuntimeOAuth(integration.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: integrationKeys.runtime(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
    },
  })
  const busy = start.isPending || start.isSuccess || signOut.isPending
  return <div className="border-t border-haku-divider-subtle">
    <dl className="[&>div]:border-b-0"><DetailRow label={`${oauth.provider} account`}>
      <StatusBadge tone={oauth.signedIn ? "positive" : "warning"}>{oauth.signedIn ? "Signed in" : "Not signed in"}</StatusBadge>
    </DetailRow></dl>
    <div className="grid gap-2 px-4 pb-3">
      {outcome && <p role={outcome.ok ? "status" : "alert"} className={"text-sm " + (outcome.ok ? "text-haku-secondary" : "text-destructive-foreground")}>{outcome.text}</p>}
      {oauth.problem && <p role="alert" className="text-sm text-warning-foreground">{oauth.problem}</p>}
      <p className="text-sm text-haku-secondary">{oauth.signedIn
        ? `The extension uses your ${oauth.provider} account through Haku. It never sees your password or tokens.`
        : `Sign in so the extension can use your ${oauth.provider} account. Haku keeps the sign-in; the extension never sees your password or tokens.`}
      {oauth.scopes.length > 0 && <> It asks for: <span className="font-mono text-xs">{oauth.scopes.join(", ")}</span>.</>}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant={oauth.signedIn ? "outline" : "jade"} size="sm" loading={start.isPending || start.isSuccess} disabled={busy} onClick={() => start.mutate()}>
          {oauth.signedIn ? "Sign in again" : `Sign in to ${oauth.provider}`}
        </Button>
        {oauth.signedIn && <Button variant="ghost" size="sm" disabled={busy} onClick={() => signOut.mutate()}>Sign out</Button>}
      </div>
      {(start.isError || signOut.isError) && <p role="alert" className="text-sm text-destructive-foreground">{problemMessage(start.error ?? signOut.error)}</p>}
      <div className="grid gap-1 pt-1">
        <p className="text-sm text-haku-secondary">Redirect URI to register in your {oauth.provider} app ({oauth.host})</p>
        <CopyField value={oauth.redirectUri} label="Redirect URI" input={input}
          onCopy={() => { void copyFieldValue(oauth.redirectUri, input).then(ok => setCopied(ok)) }} />
        {copied && <p role="status" className="text-xs text-haku-tertiary">Copied</p>}
      </div>
    </div>
  </div>
}
