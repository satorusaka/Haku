import { extensionsV1 } from "@haku/browser/v1"
import { AlertCircleIcon, ArrowRight02Icon } from "@hugeicons/core-free-icons"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Integration } from "@/api/client"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import {
  extensionPath, useExtensionConnection, useExtensionDetail, useExtensionForIntegration, useUpdateConnection, type InstalledExtension,
} from "@/features/extensions/data"
import { useMediaQuery } from "@/shell/use-media-query"
import { integrationKeys, refreshIntegrations } from "./data"
import { TestableAddress, type AddressOutcome } from "./adapter-settings"
import { RequestError } from "@haku/browser"

function validEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint)
    return Boolean(url.hostname) && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

/** One first value from a passed test (K13), such as "Media disk 2 GiB". The label and unit come from the service. */
function previewValue({ label, value, unit }: { label: string; value: number | null; unit?: string }) {
  if (value === null) return `${label} no value yet`
  const amount = numberFormat.format(value)
  return `${label} ${unit ? (unit === "%" ? amount + unit : `${amount} ${unit}`) : amount}`
}

/** What the Test button beside the address found: the first values when it worked, or what to fix. */
function testOutcome(test: Awaited<ReturnType<typeof extensionsV1.testConnection>>): AddressOutcome {
  if (test.result === "ready") {
    const values = (test.preview ?? []).map(previewValue)
    return { ok: true, text: `Haku read ${test.resourceCount} ${test.resourceCount === 1 ? "value" : "values"}${values.length ? `: ${values.join(" · ")}` : ""}.` }
  }
  if (test.result === "invalidCredentials") return { ok: true, text: "Haku reached it. It asks for a token: enter it below." }
  return { ok: false, text: testFailures[test.result].message }
}

const testFailures = {
  unreachable: { field: "endpoint", message: "Haku couldn’t reach this address, or it didn’t answer with the expected JSON." },
  incompatible: { field: "endpoint", message: "The service answered, but not in the shape this extension reads. Check the address." },
  invalidCredentials: { field: "token", message: "The service rejected the token. Check it and try again." },
  restrictedEndpoint: { field: "endpoint", message: "This address is on a private network. Allow private network addresses to use it." },
} as const

/**
 * Connect an installed extension's JSON connector (Haku Flows K12–K15): name, address and optional token, tested before
 * it is added. The token goes to the server once and is never shown again.
 */
export function ExtensionConnect({ extension, phone, open, onOpenChange, finalFocus, onDismissed }: {
  extension: InstalledExtension
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null
  onDismissed: () => void
}) {
  const detail = useExtensionDetail(extension.id)
  const connector = detail.data?.release.connector
  const formId = useId()
  const name = useRef<HTMLInputElement>(null)
  const endpoint = useRef<HTMLInputElement>(null)
  const [submitted, setSubmitted] = useState(false)
  const [form, setForm] = useState({ name: "", endpoint: "", token: "", allowPrivateEndpoint: false })
  const client = useQueryClient()
  const connection = {
    ...(form.name.trim() ? { name: form.name.trim() } : {}), endpoint: form.endpoint.trim(), allowPrivateEndpoint: form.allowPrivateEndpoint,
    ...(form.token.trim() ? { token: form.token.trim() } : {}),
  }
  const create = useMutation({
    gcTime: 0,
    mutationFn: () => extensionsV1.connect(extension.id, connection),
    onSuccess: integration => {
      client.setQueryData(integrationKeys.detail(integration.id), integration)
      void refreshIntegrations(client)
      setForm(current => ({ ...current, token: "" }))
    },
  })
  const validName = !/[\p{Cc}\p{Cs}]/u.test(form.name)
  const validUrl = validEndpoint(connection.endpoint)
  const busy = create.isPending
  const added = create.data
  // Adding tests the connection first; only a failed test stops it, and says which field to fix.
  const testResult = create.error instanceof RequestError && create.error.problem.code === "CONNECTOR_TEST_FAILED" ? create.error.problem.testResult : undefined
  const failure = testResult ? testFailures[testResult] : null
  const requestError = failure ? null : create.error
  const label = connector?.mapping.label ?? extension.manifest.title

  function change<K extends keyof typeof form>(field: K, value: typeof form[K]) {
    setForm(current => ({ ...current, [field]: value }))
    create.reset()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || added) return
    setSubmitted(true)
    if (!validName) return name.current?.focus()
    if (!validUrl) return endpoint.current?.focus()
    create.mutate()
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!busy) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }}
    title={added ? "Integration added" : `Connect ${label}`}
    description={added ? `${added.name} is connected. Editors can bind its resources on displays in their Spaces.`
      : `Haku reads this service${connector ? ` every ${connector.pollSeconds} seconds` : ""}. It only reads; nothing is changed there.`}
    initialFocus={phone ? undefined : name} finalFocus={finalFocus} showCloseButton={!added}
    footer={added ? <>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
      <Button variant="jade" render={<Link to={`/integrations/${added.id}`} />}>Open integration<StudioIcon icon={ArrowRight02Icon} /></Button>
    </> : <>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} loading={busy}>Add integration</Button>
    </>}>
    {!added && <form id={formId} onSubmit={submit} className="grid gap-4" noValidate>
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name <span className="text-haku-secondary">(optional)</span></FieldLabel>
        <Input ref={name} value={form.name} onChange={event => change("name", event.target.value)} maxLength={120}
          placeholder={label} disabled={busy} />
        {submitted && !validName ? <FieldError match>Use a name without control characters.</FieldError>
          : <FieldDescription>Leave this empty to call it {label}.</FieldDescription>}
      </Field>
      <Field invalid={(submitted && !validUrl) || failure?.field === "endpoint"}>
        <FieldLabel>Address</FieldLabel>
        <TestableAddress label="Address" value={form.endpoint} disabled={busy}
          run={async typed => testOutcome(await extensionsV1.testConnection(extension.id, {
            name: label, endpoint: typed, allowPrivateEndpoint: form.allowPrivateEndpoint, ...(form.token.trim() ? { token: form.token.trim() } : {}),
          }))}>
          <Input ref={endpoint} type="url" value={form.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder="https://service.example/data.json" maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={busy} required />
        </TestableAddress>
        {submitted && !validUrl ? <FieldError match>Enter an HTTP or HTTPS address without a query string.</FieldError>
          : failure?.field === "endpoint" ? <FieldError match>{failure.message}</FieldError>
          : <FieldDescription>The JSON endpoint this extension reads.</FieldDescription>}
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox checked={form.allowPrivateEndpoint} disabled={busy} onCheckedChange={checked => change("allowPrivateEndpoint", checked === true)} />
        <span>Allow private network addresses<span className="block text-xs text-haku-secondary">For services on your own network, such as 192.168.1.20.</span></span>
      </label>
      <Field invalid={failure?.field === "token"}>
        <FieldLabel>Token <span className="text-haku-secondary">(optional)</span></FieldLabel>
        <Input type="password" value={form.token} onChange={event => change("token", event.target.value)}
          autoComplete="off" maxLength={2048} disabled={busy} />
        {failure?.field === "token" ? <FieldError match>{failure.message}</FieldError>
          : <FieldDescription>Sent as a bearer token. Stored encrypted on the server; Haku never shows it again.</FieldDescription>}
      </Field>
      {requestError && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(requestError)}</AlertTitle>
      </Alert>}
      {failure && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>Haku tested the connection and it didn’t pass. Nothing was saved.</AlertTitle>
      </Alert>}
    </form>}
  </ResponsiveOverlay>
}

/** Where an extension connection comes from and how it is read (K16), with Edit connection for its name and token. */
export function ExtensionConnectionSection({ integration, compact }: { integration: Integration; compact: boolean }) {
  const extension = useExtensionForIntegration(integration.id, true)
  const detail = useExtensionDetail(extension?.id)
  const connection = useExtensionConnection(extension?.id, integration.id)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const connector = detail.data?.release.connector
  return <DetailSection title="Extension" compact={compact}
    footer={extension && connection.data && <Button ref={trigger} variant="outline" onClick={() => { setEditing(true); setOpen(true) }}>Edit connection</Button>}>
    <dl>
      <DetailRow label="Extension" meta={extension ? `${extension.curated ? "Curated" : "Custom"} · read-only HTTP` : undefined}>
        {extension ? <Link className="hover:underline" to={extensionPath(extension.repository)}>{extension.manifest.title} {extension.activeVersion}</Link> : "Loading…"}
      </DetailRow>
      <DetailRow label="Address" mono>{connection.data?.endpoint ?? "—"}</DetailRow>
      <DetailRow label="Polling" meta="Values turn stale when the service stops answering">{connector ? `Every ${connector.pollSeconds} s` : "—"}</DetailRow>
      <DetailRow label="Token">Stored encrypted on the server</DetailRow>
    </dl>
    {editing && extension && connection.data && <EditConnection extensionId={extension.id} integration={integration}
      connection={connection.data} open={open} onOpenChange={setOpen} finalFocus={() => trigger.current} onDismissed={() => setEditing(false)} />}
  </DetailSection>
}

function EditConnection({ extensionId, integration, connection, open, onOpenChange, finalFocus, onDismissed }: {
  extensionId: string
  integration: Integration
  connection: { endpoint: string; allowPrivateEndpoint: boolean; name: string }
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null
  onDismissed: () => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const [name, setName] = useState(integration.name)
  const [token, setToken] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const save = useUpdateConnection(extensionId, integration.id)
  const validName = Boolean(name.trim()) && !/[\p{Cc}\p{Cs}]/u.test(name)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (!validName) return
    save.mutate({ name: name.trim(), endpoint: connection.endpoint, allowPrivateEndpoint: connection.allowPrivateEndpoint,
      ...(token.trim() ? { token: token.trim() } : {}) }, { onSuccess: () => onOpenChange(false) })
  }
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!save.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title="Edit connection" description="Haku tests the connection again before saving. Its address can’t change; add a new connection for another service."
    footer={<>
      <Button variant="ghost" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} loading={save.isPending}>Test and save</Button>
    </>}>
    <form id={formId} noValidate onSubmit={submit} className="grid gap-4">
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name</FieldLabel>
        <Input value={name} onChange={event => setName(event.target.value)} maxLength={120} disabled={save.isPending} />
        {submitted && !validName && <FieldError match>Enter a connection name.</FieldError>}
      </Field>
      <Field>
        <FieldLabel>Token</FieldLabel>
        <Input type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" maxLength={2048} disabled={save.isPending} />
        <FieldDescription>Leave this empty to keep the stored token, or enter a new one to replace it.</FieldDescription>
      </Field>
      {save.isError && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(save.error)}</AlertTitle>
      </Alert>}
    </form>
  </ResponsiveOverlay>
}
