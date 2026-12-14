import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Add01Icon,
  AlertCircleIcon as CircleAlertIcon,
  ArrowRight02Icon,
  ArrowUpRight01Icon,
  Home01Icon as HomeIcon,
  InformationCircleIcon,
  PuzzleIcon as PackageIcon,
  Plug01Icon as PlugIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router"
import { RequestError } from "@haku/browser"
import { studioApi, type ConnectionConfig, type ConnectionKind } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardFooter, CardHeader, CardDescription, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { LiveShell } from "@/features/live-shell"
import { useInstalledExtensions, type InstalledExtension } from "@/features/extensions/data"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import { integrationKeys, refreshIntegrations } from "./data"
import { AdapterSettingsFields, adapterSettingsInput, invalidAdapterSetting, TestableAddress } from "./adapter-settings"
import { ExtensionConnect } from "./extension-connect"
import {
  clearHomeAssistantSignInDraft, homeAssistantSignInOutcome, readHomeAssistantSignInDraft, useHomeAssistantSignIn, withoutSignInOutcome,
  type HomeAssistantSignInDraft,
} from "./home-assistant-sign-in"

const providers = [
  { kind: "home-assistant", title: "Home Assistant", detail: "Connect lights from a Home Assistant server.", icon: HomeIcon },
  { kind: "external", title: "External adapter", detail: "Connect an adapter you run using the Haku adapter protocol.", icon: PlugIcon },
] as const

export default function AddIntegration() {
  const [kind, setKind] = useState<ConnectionKind | null>(null)
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const installed = useInstalledExtensions()
  const connectors = (installed.data ?? []).filter(extension => extension.manifest.connector)
  // Extensions that run their own code on this server (ADR-041) connect without an address or token.
  const runtimes = (installed.data ?? []).filter(extension => extension.manifest.runtime && !extension.manifest.connector)
  const [runtime, setRuntime] = useState<InstalledExtension | null>(null)
  const requested = connectors.find(extension => extension.id === params.get("extension"))
  const requestedRuntime = runtimes.find(extension => extension.id === params.get("extension"))
  const [extension, setExtension] = useState<InstalledExtension | null>(null)
  const [extensionOpen, setExtensionOpen] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const phone = useMediaQuery("(width < 768px)")
  // Back from Home Assistant without a connection: reopen its form as the Owner left it, saying what went wrong.
  const [returned, setReturned] = useState(() => {
    const outcome = homeAssistantSignInOutcome(params)
    const draft = readHomeAssistantSignInDraft()
    return outcome && !outcome.ok ? { outcome: outcome.text, draft: draft?.integrationId ? null : draft } : null
  })
  useEffect(() => {
    if (!params.has("homeAssistant")) return
    if (returned) { setKind("home-assistant"); setOpen(true) }
    clearHomeAssistantSignInDraft()
    setParams(withoutSignInOutcome(params), { replace: true })
  }, [params, returned, setParams])

  // Set up connection on an extension's page (K9) lands here with that extension's connector open.
  useEffect(() => {
    if (requested && !extension) { setExtension(requested); setExtensionOpen(true) }
    if (requestedRuntime && !runtime) { setRuntime(requestedRuntime); setKind("external"); setOpen(true) }
  }, [requested, extension, requestedRuntime, runtime])

  return <LiveShell section="integrations" title="Add integration" detail>
    <PageHeader title="Add integration" description={<p>Built-in integrations ship with Haku. Installed extensions add more. Each connection is its own integration.</p>}>
      <Link className="mt-3 inline-block text-sm underline underline-offset-2 lg:hidden" to="/integrations">Back to Integrations</Link>
    </PageHeader>
    <ul aria-label="Integration kinds" className="grid max-w-[1080px] gap-4 px-4 pb-6 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-10">
      {providers.map(provider => <li key={provider.kind}><Card className="h-full">
        <CardHeader>
          <div className="mb-2 flex items-start justify-between gap-2">
            <StudioIcon icon={provider.icon} aria-hidden className="size-5 text-haku-secondary" />
            <StatusBadge tone="positive">Built-in</StatusBadge>
          </div>
          <CardTitle render={<h2 />}>{provider.title}</CardTitle>
          <CardDescription>{provider.detail}</CardDescription>
        </CardHeader>
        <CardFooter className="mt-auto justify-end">
          <Button variant="outline" aria-label={`Add ${provider.title}`}
            onClick={event => { trigger.current = event.currentTarget; setRuntime(null); setKind(provider.kind); setOpen(true) }}>
            <StudioIcon icon={Add01Icon} />Add
          </Button>
        </CardFooter>
      </Card></li>)}
      {connectors.map(item => <li key={item.id}><Card className="h-full">
        <CardHeader>
          <div className="mb-2 flex items-start justify-between gap-2">
            <StudioIcon icon={PackageIcon} aria-hidden className="size-5 text-haku-secondary" />
            <StatusBadge tone="info">Extension</StatusBadge>
          </div>
          <CardTitle render={<h2 />}>{item.manifest.title}</CardTitle>
          <CardDescription>From the {item.manifest.title} extension, {item.activeVersion}. Read-only.</CardDescription>
        </CardHeader>
        <CardFooter className="mt-auto justify-end">
          <Button variant="outline" aria-label={`Add ${item.manifest.title}`}
            onClick={event => { trigger.current = event.currentTarget; setExtension(item); setExtensionOpen(true) }}>
            <StudioIcon icon={Add01Icon} />Add
          </Button>
        </CardFooter>
      </Card></li>)}
      {runtimes.map(item => <li key={item.id}><Card className="h-full">
        <CardHeader>
          <div className="mb-2 flex items-start justify-between gap-2">
            <StudioIcon icon={PackageIcon} aria-hidden className="size-5 text-haku-secondary" />
            <StatusBadge tone="info">Extension</StatusBadge>
          </div>
          <CardTitle render={<h2 />}>{item.manifest.title}</CardTitle>
          <CardDescription>From the {item.manifest.title} extension, {item.activeVersion}. Runs on your Haku server.</CardDescription>
        </CardHeader>
        <CardFooter className="mt-auto justify-end">
          <Button variant="outline" aria-label={`Add ${item.manifest.title}`}
            onClick={event => { trigger.current = event.currentTarget; setRuntime(item); setKind("external"); setOpen(true) }}>
            <StudioIcon icon={Add01Icon} />Add
          </Button>
        </CardFooter>
      </Card></li>)}
    </ul>
    <div className="max-w-[1080px] px-4 pb-8 sm:px-6 lg:px-10">
      <Alert variant="info">
        <StudioIcon icon={InformationCircleIcon} aria-hidden />
        <AlertTitle>Looking for another service?</AlertTitle>
        <AlertDescription>Find more integrations and widgets in Extensions. Install one once, then add a connection here.</AlertDescription>
        <AlertAction><Button variant="outline" size="sm" render={<Link to="/extensions" />}>Browse extensions</Button></AlertAction>
      </Alert>
    </div>
    {kind && <Connect key={runtime?.id ?? kind} kind={kind} runtime={runtime ?? undefined} phone={phone} open={open} onOpenChange={setOpen}
      returned={kind === "home-assistant" ? returned ?? undefined : undefined}
      finalFocus={() => trigger.current as HTMLButtonElement | null} onDismissed={() => {
        setKind(null)
        setRuntime(null)
        setReturned(null)
        if (params.has("extension")) setParams({}, { replace: true })
      }} />}
    {extension && <ExtensionConnect key={extension.id} extension={extension} phone={phone} open={extensionOpen} onOpenChange={setExtensionOpen}
      finalFocus={() => trigger.current} onDismissed={() => {
        setExtension(null)
        if (params.has("extension")) setParams({}, { replace: true })
      }} />}
  </LiveShell>
}

export function validEndpoint(endpoint: string, homeAssistant: boolean) {
  try {
    const url = new URL(endpoint)
    const protocols = homeAssistant ? ["http:", "https:"] : ["ws:", "wss:"]
    return Boolean(url.hostname) && protocols.includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

/** The address that runs an installed extension's code on this server (ADR-041). */
export const runtimeAddress = (extension: InstalledExtension) => `haku-runtime://${extension.manifest.id}`

function Connect({ kind, runtime, returned, phone, open, onOpenChange, finalFocus, onDismissed }: {
  kind: ConnectionKind
  /** An installed extension whose code runs on the server: no address, token or extension to choose. */
  runtime?: InstalledExtension
  /** Home Assistant's form, back from a sign-in that didn't add the connection. */
  returned?: { outcome: string; draft: HomeAssistantSignInDraft | null }
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
  onDismissed: () => void
}) {
  const homeAssistant = kind === "home-assistant"
  const formId = useId()
  const extensionLabel = useId()
  // An adapter can provide one installed extension's capabilities. The link is fixed once the connection is added.
  const providers = (useInstalledExtensions().data ?? []).filter(item => item.manifest.capabilities?.length)
  const name = useRef<HTMLInputElement>(null)
  const endpoint = useRef<HTMLInputElement>(null)
  const credential = useRef<HTMLInputElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [submitted, setSubmitted] = useState(false)
  // The name may stay empty: Haku names the connection after its provider, such as Home Assistant's location.
  const [config, setConfig] = useState<ConnectionConfig>(runtime
    ? { kind, name: "", endpoint: runtimeAddress(runtime), extensionId: runtime.id }
    : { kind, name: returned?.draft?.name ?? "", endpoint: returned?.draft?.endpoint ?? "", credential: "" })
  // Home Assistant signs in on its own login page by default; a long-lived access token is the fallback.
  const [method, setMethod] = useState<"sign-in" | "token">("sign-in")
  const signingIn = homeAssistant && method === "sign-in"
  const signIn = useHomeAssistantSignIn()
  const [returnedOutcome, setReturnedOutcome] = useState(returned?.outcome)
  // The linked extension's adapter settings, such as a service's API key.
  const [settings, setSettings] = useState<Record<string, string>>({})
  const linked = runtime ?? providers.find(item => item.id === config.extensionId)
  const declared = linked?.manifest.adapter?.settings ?? []
  // ADR-025: writable connections start with device control on. The Owner can turn it off before saving.
  // A module that declares no actions has no controls, so its connection starts with device control off and doesn't ask.
  const controls = !runtime || runtime.manifest.runtime?.actions !== false
  const [allowDeviceControl, setAllowDeviceControl] = useState(returned?.draft?.allowDeviceControl ?? controls)
  const client = useQueryClient()
  const create = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.createIntegration({ ...normalized, allowDeviceControl }),
    onSuccess: integration => {
      client.setQueryData(integrationKeys.detail(integration.id), integration)
      void refreshIntegrations(client)
      setConfig(current => runtime ? current : { ...current, credential: "" })
      setSettings({})
    },
  })
  const normalized = {
    ...config, name: config.name.trim() || undefined, endpoint: config.endpoint.trim(), extensionId: config.extensionId || undefined,
    settings: adapterSettingsInput(declared, settings),
  }
  const validName = !/[\p{Cc}\p{Cs}]/u.test(config.name)
  const validUrl = Boolean(runtime) || validEndpoint(normalized.endpoint, homeAssistant)
  const validCredential = Boolean(runtime) || signingIn || (Boolean(config.credential?.trim()) && !/[\p{Cc}\p{Cs}]/u.test(config.credential ?? ""))
  // Leaving for Home Assistant's login page keeps the form busy until the browser goes.
  const busy = create.isPending || signIn.isPending || signIn.isSuccess
  const added = create.data
  const failure = create.error ?? signIn.error
  // Adding tests the connection first; only a failed test stops it, and says what to fix.
  const testResult = failure instanceof RequestError && failure.problem.code === "INTEGRATION_TEST_FAILED" ? failure.problem.testResult : undefined
  const testFailure = testResult ? {
    unreachable: runtime ? "The extension’s code didn’t start. Check its settings, or its status in Extensions." : "Couldn’t reach the provider. Check its address and availability.",
    invalidCredentials: "The provider rejected the token. Check it and try again.",
    incompatible: "The provider is incompatible with this version of Haku.",
    restrictedEndpoint: "Haku can’t use this address.",
  }[testResult] : null

  useEffect(() => { if (added) close.current?.focus() }, [added])

  function change(field: "name" | "endpoint" | "credential" | "extensionId", value: string) {
    setConfig(current => ({ ...current, [field]: value }))
    create.reset()
    signIn.reset()
    setReturnedOutcome(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || added) return
    setSubmitted(true)
    if (!validName) return name.current?.focus()
    if (!validUrl) return endpoint.current?.focus()
    if (!validCredential) return credential.current?.focus()
    const unset = invalidAdapterSetting(declared, settings)
    if (unset) return document.querySelector<HTMLInputElement>(`[name="adapter-setting-${unset.key}"]`)?.focus()
    pending.current = true
    setReturnedOutcome(undefined)
    try {
      if (signingIn) await signIn.mutateAsync({ endpoint: normalized.endpoint, name: config.name, allowDeviceControl })
      else await create.mutateAsync()
    } catch {
      // The mutation renders its Problem Details.
    } finally {
      pending.current = false
    }
  }

  const title = runtime ? `Connect ${runtime.manifest.title}` : homeAssistant ? "Connect Home Assistant" : "Connect external adapter"
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} title={added ? "Integration added" : title}
    description={added ? `${added.name} is available in Integrations.` :
      runtime ? `Haku runs the ${runtime.manifest.title} extension on your server and reads the resources it reports.`
      : homeAssistant ? "Each Home Assistant server is its own integration." : "Haku connects to your adapter and reads the resources it reports."}
    initialFocus={phone ? undefined : name} finalFocus={finalFocus} showCloseButton={!added}
    footer={added ? <>
      <Button ref={close} variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
      <Button variant="jade" render={<Link to={`/integrations/${added.id}`} />}>Open integration<StudioIcon icon={ArrowRight02Icon} /></Button>
    </> : <>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      {signingIn
        ? <Button variant="jade" type="submit" form={formId} loading={busy}>Sign in with Home Assistant<StudioIcon icon={ArrowUpRight01Icon} /></Button>
        : <Button variant="jade" type="submit" form={formId} loading={busy}>{busy ? "Testing…" : "Add integration"}</Button>}
    </>}>
    {!added && <form id={formId} onSubmit={event => void submit(event)} className="grid gap-4" noValidate>
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name <span className="text-haku-secondary">(optional)</span></FieldLabel>
        <Input ref={name} value={config.name} onChange={event => change("name", event.target.value)}
          maxLength={120} placeholder={runtime ? runtime.manifest.title : homeAssistant ? "Home Assistant · Home" : "Weather station"} disabled={busy} />
        {submitted && !validName ? <FieldError match>Use a name without control characters.</FieldError>
          : <FieldDescription>{runtime ? `Leave this empty to call it ${runtime.manifest.title}.`
            : homeAssistant ? "Leave this empty to use your Home Assistant’s location name." : "Leave this empty to use the name the adapter gives."}</FieldDescription>}
      </Field>
      {!runtime && <>
      <Field invalid={submitted && !validUrl}>
        <FieldLabel>{homeAssistant ? "Base URL" : "Adapter endpoint"}</FieldLabel>
        <TestableAddress label={homeAssistant ? "Base URL" : "Adapter endpoint"} value={config.endpoint} disabled={busy}
          run={typed => studioApi.testIntegrationAddress({ kind: homeAssistant ? "home-assistant" : "external", endpoint: typed })}>
          <Input ref={endpoint} type="url" value={config.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder={homeAssistant ? "https://home-assistant.example" : "wss://adapter.example/haku"}
            maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={busy} required />
        </TestableAddress>
        {submitted && !validUrl ? <FieldError match>{homeAssistant ? "Enter an HTTP or HTTPS base URL." : "Enter a WS or WSS endpoint."}</FieldError>
          : <FieldDescription>{homeAssistant ? "Plain HTTP is allowed only on your private network." : "Use WSS unless the server allows this private adapter host."}</FieldDescription>}
      </Field>
      {signingIn ? <Field>
        <FieldLabel>Sign-in</FieldLabel>
        <FieldDescription>You’ll sign in on your Home Assistant, then come back here. This browser needs to reach the address above. Haku keeps the sign-in encrypted until you revoke it in your Home Assistant profile.</FieldDescription>
        <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("token"); signIn.reset(); setReturnedOutcome(undefined) }}>Use a long-lived access token instead</Button>
      </Field> : <Field invalid={submitted && !validCredential}>
        <FieldLabel>{homeAssistant ? "Long-lived access token" : "Adapter token"}</FieldLabel>
        <Input ref={credential} type="password" value={config.credential ?? ""} onChange={event => change("credential", event.target.value)}
          autoComplete="off" maxLength={4096} disabled={busy} required />
        {submitted && !validCredential ? <FieldError match>Enter a valid token.</FieldError>
          : <FieldDescription>{homeAssistant
            ? "Create one under Security in your Home Assistant profile. Haku stores it encrypted on the server."
            : "Haku stores this token encrypted on the server."}</FieldDescription>}
        {homeAssistant && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("sign-in"); create.reset() }}>Sign in with Home Assistant instead</Button>}
      </Field>}
      {!homeAssistant && providers.length > 0 && <Field>
        <FieldLabel id={extensionLabel}>Extension</FieldLabel>
        <Select items={[{ value: "", label: "None" }, ...providers.map(item => ({ value: item.id, label: item.manifest.title }))]}
          value={config.extensionId ?? ""} onValueChange={value => change("extensionId", value ?? "")} disabled={busy}>
          <SelectTrigger aria-labelledby={extensionLabel}><SelectValue /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            <SelectItem value="">None</SelectItem>
            {providers.map(item => <SelectItem key={item.id} value={item.id}>{item.manifest.title}</SelectItem>)}
          </SelectPopup>
        </Select>
        <FieldDescription>Choose the extension this adapter serves to use its capabilities. You can’t change this later.</FieldDescription>
      </Field>}
      </>}
      {!homeAssistant && <AdapterSettingsFields declared={declared} values={settings} submitted={submitted} disabled={busy} extension={linked}
        onChange={(key, value) => { setSettings(current => ({ ...current, [key]: value })); create.reset() }} />}
      {controls && <Field>
        <FieldLabel className="flex justify-between gap-3">
          Allow device control
          <Switch checked={allowDeviceControl} onCheckedChange={setAllowDeviceControl} disabled={busy} />
        </FieldLabel>
        <FieldDescription>{allowDeviceControl
          ? "Anyone using a paired display can operate the controls published for this connection. You can turn this off later."
          : "Published widgets show state only. You can turn device control on later from the integration page."}</FieldDescription>
      </Field>}
      {(failure || testFailure || returnedOutcome) && <Alert variant="error" role="alert">
        <StudioIcon icon={CircleAlertIcon} aria-hidden /><AlertTitle>{testFailure ?? (failure ? problemMessage(failure) : returnedOutcome)}</AlertTitle>
      </Alert>}
    </form>}
  </ResponsiveOverlay>
}
