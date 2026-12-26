import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import type { V1IntegrationDeviceSignIn } from "@haku/contracts"
import { studioApi, type Integration, type IntegrationSignIn } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Button } from "@/components/ui/button"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { DetailRow } from "@/components/haku/detail-section"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { AlertCircleIcon, ArrowUpRight01Icon, Copy01Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import { integrationKeys } from "./data"

/** What the provider's trip back said, from the query Haku returns the Owner with. */
function signInOutcome(code: string | null, providerError: string | null, provider: string) {
  const detail = providerError ? ` (${providerError})` : ""
  switch (code) {
    case null: return null
    case "signed-in": return { ok: true, text: `Signed in to ${provider}.` }
    case "OAUTH_DENIED": return { ok: false, text: `${provider} didn’t sign you in${detail}. Try again.` }
    case "OAUTH_EXCHANGE_FAILED": return { ok: false, text: `${provider} refused the sign-in${detail}. Check the client ID and secret in Settings, and the redirect URI below.` }
    default: return { ok: false, text: "That sign-in expired or was started elsewhere. Sign in again." }
  }
}

/**
 * Sign-in for an extension connection (HAK-510), from the one sign-in coordinator. Haku runs it and keeps the tokens;
 * the extension never sees them. OAuth sends the Owner to the provider's page and back; a device sign-in shows a code
 * to enter on the provider's site. Revoke forgets the sign-in.
 */
export function SignInRow({ integration, frame }: { integration: Integration; /** Lays it out in a narrow column, inside what this returns. */ frame?: (rows: ReactNode) => ReactNode }) {
  const signIn = useQuery({
    queryKey: integrationKeys.signIn(integration.id),
    queryFn: ({ signal }) => studioApi.integrationSignIn(integration.id, signal),
  })
  if (!signIn.data) return null
  return frame ? frame(<SignInRows integration={integration} signIn={signIn.data} narrow />) : <SignInRows integration={integration} signIn={signIn.data} />
}

function SignInRows({ integration, signIn, narrow }: { integration: Integration; signIn: IntegrationSignIn; narrow?: boolean }) {
  const client = useQueryClient()
  const phone = useMediaQuery("(width < 768px)")
  const [params, setParams] = useSearchParams()
  const [outcome] = useState(() => signInOutcome(params.get("signIn"), params.get("providerError"), signIn.provider))
  const [copied, setCopied] = useState(false)
  const [device, setDevice] = useState<V1IntegrationDeviceSignIn | null>(null)
  const [deviceOpen, setDeviceOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (!params.has("signIn")) return
    setParams(current => { current.delete("signIn"); current.delete("providerError"); return current }, { replace: true })
  }, [params, setParams])
  const refresh = () => {
    void client.invalidateQueries({ queryKey: integrationKeys.signIn(integration.id) })
    void client.invalidateQueries({ queryKey: integrationKeys.runtime(integration.id) })
    void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
  }
  const start = useMutation({
    mutationFn: () => studioApi.startIntegrationSignIn(integration.id),
    onSuccess: started => {
      if ("authorizeUrl" in started) return window.location.assign(started.authorizeUrl)
      setDevice(started.device)
      setDeviceOpen(true)
      // Polling stops once a code ends; a new code starts it again.
      void client.invalidateQueries({ queryKey: integrationKeys.signIn(integration.id) })
    },
  })
  const revoke = useMutation({ mutationFn: () => studioApi.revokeIntegrationSignIn(integration.id), onSuccess: refresh })
  const redirecting = start.isPending || (start.isSuccess && "authorizeUrl" in start.data)
  const busy = redirecting || revoke.isPending
  return <div className={narrow ? undefined : "border-t border-haku-divider-subtle"}>
    <dl className={narrow ? "grid gap-4 [&>div]:block [&>div]:min-h-0 [&>div]:border-b-0 [&>div]:p-0 [&_dd]:mt-2 [&_dt]:pt-0" : "[&>div]:border-b-0"}><DetailRow label={`${signIn.provider} account`} stack>
      <StatusBadge tone={signIn.signedIn ? "positive" : "warning"}>{signIn.signedIn ? "Signed in" : "Not signed in"}</StatusBadge>
      {outcome && <p role={outcome.ok ? "status" : "alert"} className={"text-sm " + (outcome.ok ? "text-haku-secondary" : "text-destructive-foreground")}>{outcome.text}</p>}
      {signIn.problem && <p role="alert" className="text-sm text-warning-foreground">{signIn.problem}</p>}
      {signIn.scopes.length > 0 && <p className="font-mono text-xs wrap-anywhere text-haku-secondary">{signIn.scopes.join(", ")}</p>}
      <div className="flex flex-wrap gap-2">
        <Button ref={trigger} variant={signIn.signedIn ? "outline" : "jade"} size="sm" loading={redirecting} disabled={busy} onClick={() => start.mutate()}>
          {signIn.signedIn ? "Sign in again" : `Sign in to ${signIn.provider}`}
        </Button>
        {signIn.signedIn && signIn.revocable && <Button variant="ghost" size="sm" disabled={busy} onClick={() => revoke.mutate()}>Revoke</Button>}
      </div>
      {(start.isError || revoke.isError) && <p role="alert" className="text-sm text-destructive-foreground">{problemMessage(start.error ?? revoke.error)}</p>}
    </DetailRow>
    {signIn.redirectUri && <DetailRow label="Redirect URI" stack>
      <div className="grid w-full gap-1">
        <CopyField value={signIn.redirectUri} label="Redirect URI" input={input}
          onCopy={() => { void copyFieldValue(signIn.redirectUri!, input).then(ok => setCopied(ok)) }} />
        <p className="text-xs text-haku-tertiary">{copied ? "Copied" : `Register in your ${signIn.provider} app`}</p>
      </div>
    </DetailRow>}
    </dl>
    {device && <DeviceSignIn phone={phone} integration={integration} provider={signIn.provider} started={device} open={deviceOpen}
      onOpenChange={setDeviceOpen} onClosed={() => { setDevice(null); start.reset(); refresh() }} again={() => start.mutate()}
      againPending={start.isPending} finalFocus={() => trigger.current} />}
  </div>
}

/**
 * The code to enter on the provider's site (RFC 8628). Haku polls the provider; Studio polls Haku every 2 seconds
 * while this is open and closes it once the sign-in is kept.
 */
function DeviceSignIn({ phone, integration, provider, started, open, onOpenChange, onClosed, again, againPending, finalFocus }: {
  phone: boolean; integration: Integration; provider: string; started: V1IntegrationDeviceSignIn; open: boolean
  onOpenChange: (open: boolean) => void; onClosed: () => void; again: () => void; againPending: boolean; finalFocus: () => HTMLElement | null
}) {
  const [copied, setCopied] = useState<string | null>(null)
  const status = useQuery({
    queryKey: integrationKeys.signIn(integration.id),
    queryFn: ({ signal }) => studioApi.integrationSignIn(integration.id, signal),
    enabled: open,
    refetchInterval: query => query.state.data?.device?.status === "waiting" || !query.state.data?.device ? 2000 : false,
  })
  // A newer code from "Get a new code" replaces what the server last said.
  const current = status.data?.device?.userCode === started.userCode ? status.data.device : started
  const signedIn = current.status === "signed-in"
  const ended = current.status === "denied" || current.status === "expired" || current.status === "failed"
  const site = current.verificationUri.replace(/^https?:\/\//, "")
  async function copy() {
    try {
      await navigator.clipboard.writeText(current.userCode)
      setCopied("Code copied.")
    } catch {
      setCopied("Select the code and copy it.")
    }
  }
  const close = <Button variant={signedIn ? "jade" : "ghost"} onClick={() => onOpenChange(false)}>{signedIn ? "Done" : "Cancel"}</Button>
  const footer = signedIn ? close : ended
    ? <>{close}<Button variant="jade" loading={againPending} onClick={again}><StudioIcon icon={ReloadIcon} />Get a new code</Button></>
    : <>{close}<Button variant="jade" render={<a href={current.verificationUriComplete ?? current.verificationUri} target="_blank" rel="noreferrer noopener" />}>
      Open {provider}<StudioIcon icon={ArrowUpRight01Icon} />
    </Button></>
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange}
    onOpenChangeComplete={next => { if (!next) onClosed() }} finalFocus={finalFocus}
    title={`Sign in to ${provider}`}
    description={signedIn ? `Signed in. The extension restarted with your ${provider} account.` : `Enter this code on ${provider} from any phone or computer.`}
    footer={footer}>
    {!signedIn && !ended && <div className="grid gap-4">
      <div className="flex items-center justify-center gap-2 rounded-lg border border-haku-divider-subtle py-5">
        <output aria-label={`${provider} code`} className="font-mono text-2xl tracking-[0.2em] select-all">{current.userCode}</output>
        <Button variant="ghost" size="icon" aria-label="Copy code" onClick={() => void copy()}><StudioIcon icon={Copy01Icon} /></Button>
      </div>
      <p className="text-sm text-haku-secondary">
        Open <span className="font-medium text-haku-primary">{site}</span> and enter the code.
        It works for {Math.max(1, Math.round((Date.parse(current.expiresAt) - Date.now()) / 60000))} minutes.
      </p>
      <p role="status" className="flex items-center gap-2 text-sm"><Spinner />{copied ?? `Waiting for you on ${provider}…`}</p>
    </div>}
    {ended && <Alert variant="warning"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{current.status === "denied" ? `${provider} sign-in was cancelled` : current.status === "expired" ? "The code expired"
        : `${provider} refused the sign-in${current.problem ? ` (${current.problem})` : ""}`}</AlertTitle>
      <AlertDescription>{current.problem?.includes("client") ? "Check the client ID and secret in Settings, then get a new code." : "Get a new code to try again."}</AlertDescription>
    </Alert>}
  </ResponsiveOverlay>
}

