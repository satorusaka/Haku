import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Field, FieldLabel } from "@/components/ui/field"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { useRef, useState } from "react"
import { logsUrl, studioApi, type Integration, type IntegrationProvider, type IntegrationRuntime } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { useMediaQuery } from "@/shell/use-media-query"
import { StudioIcon } from "@/components/haku/icon"
import { bytes, cpu } from "@/features/extensions/runtime-permissions"
import { StatusBadge } from "@/shell/status-badge"
import { SignInRow } from "./sign-in-row"
import { integrationKeys, runtimeQuery } from "./data"
import { lastContact, sinceContact } from "./integration-state"
import { Fact, Facts, MainSection, SideSection } from "./side-section"
import { TextSkeleton } from "@/components/haku/loading"


const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`
const time = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" })
const shownLogLines = 12

/** What a connection's code is doing (HAK-207). */
export const useRuntime = (integration: Integration) => useQuery(runtimeQuery(integration.id))

/** Beside the page: the code running for this connection, refreshed every 10 seconds while the page is open. */
export function RuntimeSide({ integration, provider }: { integration: Integration; provider: IntegrationProvider | undefined }) {
  const status = useRuntime(integration)
  return <>
    {/* One that signs in at its address does so from the connection. */}
    {!provider?.signsInAtAddress && <SignInRow integration={integration} frame={children => <SideSection title="Account">{children}</SideSection>} />}
    {status.data && status.data.location.asked !== "none" && <LocationSection integration={integration} location={status.data.location} />}
    {status.data && <CertificateSection integration={integration} status={status.data} />}
    <SideSection title="On this server">
      {status.data ? <RuntimeFacts status={status.data} enabled={integration.enabled} /> : <Facts><Fact label="State">{status.isError ? "Unavailable" : <TextSkeleton />}</Fact></Facts>}
    </SideSection>
  </>
}

/** Only times it stopped by itself, such as a crash; a saved setting or an update doesn't count. */
const RestartsFact = ({ count }: { count: number }) => count > 0 && <Fact label="Restarts">{`${count.toLocaleString()} since the server started`}</Fact>

function RuntimeFacts({ status, enabled }: { status: IntegrationRuntime; enabled: boolean }) {
  if (!status.running) return <Facts><Fact label="State"><StatusBadge>{enabled ? "Not running" : "Stopped"}</StatusBadge></Fact><RestartsFact count={status.restarts} /></Facts>
  const refused = Object.entries(status.refusedBy).sort((first, second) => second[1] - first[1])
  const problems = [
    status.failedCalls ? plural(status.failedCalls, "failed call") : "",
    status.budgetHits ? `${plural(status.budgetHits, "call")} over a time or size limit` : "",
    status.droppedMessages ? plural(status.droppedMessages, "dropped message") : "",
  ].filter(Boolean)
  return <Facts>
    <Fact label="State"><StatusBadge tone={status.failedCalls ? "warning" : "positive"}>Running</StatusBadge></Fact>
    <Fact label="Running since">{lastContact(status.startedAt)}</Fact>
    <Fact label="Last refresh">{status.lastRefreshAt ? sinceContact(status.lastRefreshAt) : "Not yet"}</Fact>
    {problems.length > 0 && <Fact label="Problems">{problems.join(", ")}</Fact>}
    <Fact label="Requests">{`${status.requests.toLocaleString()} · ${bytes(status.bytesIn)}${status.refused ? ` · ${status.refused.toLocaleString()} refused` : ""}`}</Fact>
    {refused.length > 0 && <Fact label="Refused hosts" mono>
      {refused.slice(0, 6).map(([host, count]) => `${host} (${count})`).join(", ")}{refused.length > 6 ? `, ${refused.length - 6} more` : ""}
    </Fact>}
    <Fact label="Memory">{status.usage ? bytes(status.usage.memoryBytes) : "Unavailable"}</Fact>
    <Fact label="CPU">{status.usage ? cpu(status.usage.cpuPercent) : "Unavailable"}</Fact>
    <RestartsFact count={status.restarts} />
  </Facts>
}

/** The module's own log lines and Haku's errors; secrets never reach them. Open from the start while something is wrong. */
export function LogSection({ integration }: { integration: Integration }) {
  const status = useRuntime(integration).data
  const [open, setOpen] = useState<boolean>()
  if (!status) return null
  const download = <Button variant="ghost" className="-me-2" render={<a href={logsUrl(integration.id)} download aria-label="Download log" />}>Download</Button>
  // What it logged before it stopped is still in the download.
  if (!status.running) return <MainSection title="Log" action={download}>{null}</MainSection>
  const shown = open ?? (integration.status !== "ready" && integration.status !== "connecting")
  const logs = status.logs.slice(-shownLogLines).reverse()
  return <MainSection title="Log" action={<div className="flex gap-2">{download}<Button variant="ghost" className="-me-2" aria-expanded={shown} aria-label={shown ? "Hide log" : "Show log"} onClick={() => setOpen(!shown)}>
    {shown ? "Hide" : "Show"}<StudioIcon icon={ArrowDown01Icon} aria-hidden className={shown ? "rotate-180" : undefined} />
  </Button></div>}>
    {shown && (logs.length ? <ol aria-label="Recent log, newest first" className="mt-3 grid gap-1.5 font-mono text-xs leading-5">
      {logs.map((line, index) => <li key={`${line.at}-${index}`} className="grid grid-cols-[auto_3rem_minmax(0,1fr)] gap-x-3">
        <time dateTime={line.at} className="text-haku-tertiary">{time.format(new Date(line.at))}</time>
        <span className={line.level === "error" ? "text-destructive-foreground" : line.level === "warn" ? "text-warning-foreground" : "text-haku-tertiary"}>{line.level}</span>
        <span className="wrap-anywhere text-haku-secondary">{line.message}</span>
      </li>)}
    </ol> : <p className="mt-2 text-sm text-haku-secondary">Nothing logged since it started.</p>)}
  </MainSection>
}

/**
 * A module that asks for the precise household location can be given an approximate one, about 1 km, instead
 * (ADR-041). It restarts so the change applies. Modules that ask for less have nothing to lower.
 */
function LocationSection({ integration, location }: { integration: Integration; location: IntegrationRuntime["location"] }) {
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: (approximate: boolean) => studioApi.setIntegrationRuntimeLocation(integration.id, approximate),
    onSuccess: next => {
      client.setQueryData<IntegrationRuntime>(integrationKeys.runtime(integration.id), current => current && { ...current, location: next })
      void client.invalidateQueries({ queryKey: integrationKeys.runtime(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.access(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
    },
  })
  const label = { none: "Not used", coarse: "Approximate, about 1 km", precise: location.approximate ? "Approximate, about 1 km" : "Precise" }[location.asked]
  return <SideSection title="Location">
    <p className="text-sm text-haku-secondary">{label}</p>
    {location.asked === "precise" && <Field className="mt-3 w-full">
      <FieldLabel className="flex w-full items-center justify-between gap-3 font-normal text-haku-primary">
        <span className="grid gap-0.5">Use approximate location<span className="text-xs text-haku-secondary">About 1 km. Restarts the extension.</span></span>
        <Switch checked={location.approximate} disabled={change.isPending} onCheckedChange={checked => change.mutate(checked)} />
      </FieldLabel>
    </Field>}
    {change.isError && <p role="alert" className="mt-2 text-sm text-destructive-foreground">{problemMessage(change.error)}</p>}
  </SideSection>
}

const shortFingerprint = (fingerprint: string) => `${fingerprint.slice(0, 11)}…${fingerprint.slice(-11)}`
const hostOf = (origin: string) => origin.replace(/^https:\/\//, "")

/**
 * Local devices with self-signed certificates (ADR-041, HAK-207). Haku refuses a certificate it can't verify and lists
 * it here; the Owner checks the fingerprint against the device and trusts it for this connection. The module only ever
 * reaches devices at the address the Owner typed, so trusting one can't open anything else.
 */
function CertificateSection({ integration, status }: { integration: Integration; status: IntegrationRuntime }) {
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
  return <SideSection title="Device certificates">
    <ul className="grid gap-3">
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
  </SideSection>
}
