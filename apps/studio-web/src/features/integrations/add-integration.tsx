import { useMutation, useQueryClient } from "@tanstack/react-query"
import { AlertCircleIcon as CircleAlertIcon, ArrowRight01Icon, ArrowRight02Icon, ArrowUpRight01Icon, PuzzleIcon, ReloadIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { RequestError } from "@haku/browser"
import { studioApi, type IntegrationProvider } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { SearchField } from "@/components/haku/search-field"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { extensionPath, useCatalog, useInstalledExtensions, type CatalogItem } from "@/features/extensions/data"
import { Thumbnail, useEntries } from "@/features/extensions/discover"
import { ExtensionIcon, IconTile } from "@/features/extensions/extension-icon"
import { inset } from "@/features/extensions/updates"
import { LiveShell } from "@/features/live-shell"
import { useHousehold } from "@/api/queries"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import { integrationKeys, refreshIntegrations, useIntegrations, useProviders } from "./data"
import { byUrgency, columnLabel, ConnectionStatus, SourceBadge, urgent } from "./integration-state"
import { KindIcon } from "./kind-icon"
import { asksFor, manifestAsksFor, offerOf, useOffers, type Offer } from "./offer"
import { kindSummary } from "./resource-kinds"
import { apiKeyRefusal } from "./api-key"
import { ConnectionSettingsFields, connectionSettingsInput, invalidConnectionSetting, TestableAddress } from "./connection-settings"
import {
  clearSignInDraft, readSignInDraft, readSignInReturn, signInOutcome, useAddressSignIn, withoutSignInReturn, type AddressSignInDraft,
} from "./address-sign-in"

type Show = "all" | "ready" | "install"
const shows: { value: Show; label: string }[] = [{ value: "all", label: "All" }, { value: "ready", label: "Ready" }, { value: "install", label: "Needs install" }]
const noItems: CatalogItem[] = []

export default function AddIntegration() {
  const providers = useProviders()
  const [provider, setProvider] = useState<IntegrationProvider | null>(null)
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const requested = providers.data?.find(item => item.extensionId !== null && item.extensionId === params.get("extension"))
  const trigger = useRef<HTMLElement | null>(null)
  const phone = useMediaQuery("(width < 768px)")
  // Back from the provider's login page without a connection: reopen its form as the Owner left it, saying what went wrong.
  const [returned, setReturned] = useState(() => {
    const outcome = readSignInReturn(params)
    const draft = readSignInDraft()
    return outcome && outcome.code !== "signed-in" ? { outcome, draft: draft?.integrationId ? null : draft } : null
  })
  useEffect(() => {
    if (!params.has("signIn")) return
    clearSignInDraft()
    setParams(withoutSignInReturn(params), { replace: true })
  }, [params, setParams])
  useEffect(() => {
    if (!returned || provider) return
    // Without a draft (private browsing), the only provider that signs in this way is the one they came from.
    const from = providers.data?.find(item => item.signsInAtAddress && (!returned.draft || item.id === returned.draft.provider))
    if (from) { setProvider(from); setOpen(true) }
  }, [providers.data, returned, provider])

  // Set up connection on an extension's page (K9) lands here with that extension's form open.
  useEffect(() => {
    if (requested && !provider) { setProvider(requested); setOpen(true) }
  }, [requested, provider])

  const [search, setSearch] = useState("")
  const [show, setShow] = useState<Show>("all")
  const offers = useOffers()
  const integrations = useIntegrations().data
  const catalog = useCatalog()
  const installed = useInstalledExtensions().data
  const entries = useEntries(catalog.data?.items ?? noItems, installed)
  const term = search.trim().toLowerCase()
  const matches = (title: string, description: string | null | undefined, { kinds }: Offer) =>
    !term || `${title} ${description ?? ""} ${kinds.map(kind => kind.label).join(" ")}`.toLowerCase().includes(term)
  const ready = (providers.data ?? []).map(item => ({ item, offer: offers(item) })).filter(({ item, offer }) => matches(item.title, item.description, offer))
  // Only extensions that connect to something; the rest are widgets alone.
  const toInstall = entries.flatMap(entry => entry.manifest?.runtime && !entry.installed ? [{ entry, manifest: entry.manifest, offer: offerOf(entry.manifest, entry.widgets) }] : [])
    .filter(({ entry, manifest, offer }) => matches(entry.title, manifest.description, offer))
  const nothing = !(show !== "install" && ready.length) && !(show !== "ready" && toInstall.length)
  const worst = (item: IntegrationProvider) => integrations?.filter(each => each.kind === item.kind && (each.extensionId ?? null) === item.extensionId)
    .sort(byUrgency)[0]

  return <LiveShell section="integrations" page="new" title="Add integration" detail>
    <PageHeader title="Add integration">
      {providers.isSuccess && <div className="mt-4 flex flex-wrap items-center gap-2">
        <SearchField label="Search integrations" value={search} onSearch={setSearch} className="w-full md:w-80" />
        <ChoiceSegments aria-label="Show" value={show} onChange={setShow} options={shows} />
      </div>}
    </PageHeader>
    {providers.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integrations…</p>
      : providers.isError ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="Couldn’t load integrations" description={problemMessage(providers.error)}
        action={<Button variant="outline" onClick={() => void providers.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
      : <div className="pb-10">
        {show !== "install" && ready.length > 0 && <OfferGrid label="Integrations to add">{ready.map(({ item, offer }) => {
          const own = worst(item)
          return <OfferCell key={item.id} icon={<IconTile size={40} src={item.iconUrl} icon={item.icon} />} title={item.title} description={item.description}
            badge={own && urgent(own) ? <ConnectionStatus status={own.status} apiKey={Boolean(item.apiKey)} />
              : item.connections ? <StatusBadge tone="positive">{item.connections === 1 ? "Connected" : `${item.connections} connected`}</StatusBadge>
              : <SourceBadge builtIn={item.builtIn} />}
            offer={offer} asks={asksFor(item)}
            action={<Button variant="outline" aria-label={`${item.connections ? "Add another" : "Connect"} ${item.title}`}
              onClick={event => { trigger.current = event.currentTarget; setProvider(item); setOpen(true) }}>{item.connections ? "Add another" : "Connect"}</Button>} />
        })}</OfferGrid>}
        {nothing && term && <EmptyState icon={<StudioIcon icon={Search01Icon} />} title="No integrations match"
          action={<Button variant="outline" onClick={() => setSearch("")}>Clear search</Button>} />}
        {show !== "ready" && <>
          <div className={cn("flex min-h-14 items-center justify-between gap-3 border-t border-b border-haku-divider-subtle bg-haku-raised", inset)}>
            <h2 className={columnLabel}>From the catalog</h2>
            <Button variant="ghost" className="-me-2" render={<Link to="/extensions" />}>All extensions<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>
          </div>
          {toInstall.length > 0 && <OfferGrid label="Extensions to install" flush>{toInstall.map(({ entry, manifest, offer }) => <WidgetRegistryContext.Provider key={entry.repository} value={entry.registry}>
            <OfferCell icon={<ExtensionIcon size={40} manifest={manifest} />} title={entry.title} description={manifest.description} badge={<SourceBadge builtIn={false} />}
              offer={offer} asks={manifestAsksFor(manifest)}
              action={<Button variant="outline" aria-label={`Install ${entry.title}`}
                render={<Link to={extensionPath(entry.repository)} state={{ install: entry.version }} />}>Install</Button>} />
          </WidgetRegistryContext.Provider>)}</OfferGrid>}
        </>}
      </div>}
    {provider && <Connect key={provider.id} provider={provider} phone={phone} open={open} onOpenChange={setOpen}
      returned={provider.signsInAtAddress && returned ? { outcome: signInOutcome(returned.outcome, provider.title).text, draft: returned.draft } : undefined}
      finalFocus={() => trigger.current as HTMLButtonElement | null} onDismissed={() => {
        setProvider(null)
        setReturned(null)
        if (params.has("extension")) setParams({}, { replace: true })
      }} />}
  </LiveShell>
}

const columns = "grid sm:grid-cols-2 xl:grid-cols-3"

/** The same cells as Discover, with lines that run to the canvas edges. */
const OfferGrid = ({ label, flush, children }: { label: string; /** Under a band that draws the line. */ flush?: boolean; children: ReactNode }) => <div className="overflow-x-clip">
  <ul aria-label={label} className={cn("-me-px border-haku-divider-subtle", !flush && "border-t", columns)}>{children}</ul>
</div>

function OfferCell({ icon, title, description, badge, action, offer: { kinds, widgets }, asks }: {
  icon: ReactNode; title: string; description: string | null | undefined; badge: ReactNode; action: ReactNode; offer: Offer; asks: string
}) {
  return <li className="flex min-w-0 flex-col border-e border-b border-haku-divider-subtle transition-colors hover:bg-haku-raised">
    <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
      {icon}
      <div className="min-w-0 flex-1"><h3 className="truncate text-sm leading-5">{title}</h3><span className="mt-1 flex">{badge}</span></div>
      {action}
    </div>
    <div className="grid h-60 place-items-center overflow-hidden px-4">
      {!widgets ? null : widgets.length ? <Thumbnail widgets={widgets} /> : <span className="text-sm text-haku-secondary">No previews</span>}
    </div>
    <p className="mt-auto line-clamp-2 min-h-10 px-4 text-sm leading-5 text-haku-secondary sm:px-6">{description}</p>
    <dl className="mt-4 grid grid-cols-3 divide-x divide-haku-divider-subtle border-t border-haku-divider-subtle">
      {[["Brings in", kindSummary(kinds, 1) || "—"], ["Asks for", asks], ["Widgets", widgets?.length ?? "—"]].map(([label, value], index) =>
        <div key={label} className={cn("min-w-0 px-4 py-3", !index && "sm:ps-6")}>
          <dt className="truncate font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase">{label}</dt><dd className="truncate text-xs leading-5 tabular-nums">{value}</dd>
        </div>)}
    </dl>
  </li>
}

/** What the connection adds to Haku, in a few lines. */
function YouGet({ provider }: { provider: IntegrationProvider }) {
  const { kinds, widgets } = useOffers()(provider)
  const devices = kinds.filter(kind => kind.id !== "photos")
  const own = widgets?.map(widget => widget.title) ?? []
  const lines: [string, string][] = [
    ...provider.photos ? [["photo_library", "Photo backgrounds and the Photos widget"] as [string, string]] : [],
    ...devices.length ? [[devices[0]!.icon ?? "database", kindSummary(devices, 4)] as [string, string]] : [],
    ...own.length ? [["widgets", own.length > 3 ? `${own.length} widgets, such as ${own.slice(0, 2).join(" and ")}` : `${own.join(", ")} ${own.length === 1 ? "widget" : "widgets"}`] as [string, string]] : [],
  ]
  if (!lines.length) return null
  return <section aria-label="You get" className="-mx-6 border-t border-haku-divider-subtle px-6 pt-4">
    <h3 className="text-sm font-medium">You get</h3>
    <ul className="mt-2 grid gap-1.5 text-sm text-haku-secondary">{lines.map(([icon, text]) => <li key={text} className="flex items-center gap-2.5"><KindIcon icon={icon} />{text}</li>)}</ul>
  </section>
}

export function validBaseUrl(endpoint: string) {
  try {
    const url = new URL(endpoint)
    return Boolean(url.hostname) && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

/** One form for every provider, asking only what its description says it needs. */
export function Connect({ provider, returned, phone, open, onOpenChange, finalFocus, onDismissed, onAdded }: {
  provider: IntegrationProvider
  /** Back from a sign-in that didn't add the connection. */
  returned?: { outcome: string; draft: AddressSignInDraft | null }
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
  onDismissed: () => void
  /** Setup has its own next step: the form closes once the connection is added, instead of offering to open it. */
  onAdded?: () => void
}) {
  const formId = useId()
  const name = useRef<HTMLInputElement>(null)
  const endpoint = useRef<HTMLInputElement>(null)
  const credential = useRef<HTMLInputElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const focusKey = useRef(false)
  const [submitted, setSubmitted] = useState(false)
  // The name may stay empty: Haku names the connection after its provider, such as Home Assistant's location.
  const [config, setConfig] = useState({
    name: returned?.draft?.name ?? "", endpoint: provider.endpoint ?? returned?.draft?.endpoint ?? "", credential: "",
  })
  // Signing in on the provider's own page comes first; a token is the fallback.
  const [method, setMethod] = useState<"sign-in" | "token">(provider.signsInAtAddress ? "sign-in" : "token")
  const signingIn = method === "sign-in"
  const asksToken = Boolean(provider.token) && !signingIn
  const signIn = useAddressSignIn()
  const [returnedOutcome, setReturnedOutcome] = useState(returned?.outcome)
  // The provider's settings, such as a service's API key.
  const [settings, setSettings] = useState<Record<string, string>>({})
  // Adding asks only for required settings; the rest are on the Settings tab (doc 12).
  const declared = provider.settings.filter(setting => setting.required)
  // ADR-025: writable connections start with device control on. The Owner can turn it off before saving.
  // A provider without controls starts with device control off and doesn't ask.
  const { controls } = provider
  const [allowDeviceControl, setAllowDeviceControl] = useState(returned?.draft?.allowDeviceControl ?? controls)
  const client = useQueryClient()
  const create = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.createIntegration({ ...normalized, allowDeviceControl }),
    onSuccess: integration => {
      client.setQueryData(integrationKeys.detail(integration.id), integration)
      void refreshIntegrations(client)
      setConfig(current => ({ ...current, credential: "" }))
      setSettings({})
      onAdded?.()
    },
  })
  const normalized = {
    kind: provider.kind, ...provider.extensionId ? { extensionId: provider.extensionId } : {},
    name: config.name.trim() || undefined, endpoint: config.endpoint.trim(), ...asksToken ? { credential: config.credential } : {},
    settings: connectionSettingsInput(declared, settings),
  }
  const validName = !/[\p{Cc}\p{Cs}]/u.test(config.name)
  const validUrl = !provider.address || validBaseUrl(normalized.endpoint)
  const validCredential = !asksToken || (Boolean(config.credential.trim()) && !/[\p{Cc}\p{Cs}]/u.test(config.credential))
  // Leaving for the provider's login page keeps the form busy until the browser goes.
  const busy = create.isPending || (create.isSuccess && Boolean(onAdded)) || signIn.isPending || signIn.isSuccess
  const added = onAdded ? undefined : create.data
  const failure = create.error ?? signIn.error
  // A refused API key is explained at its field, not in an alert (HAK-540).
  const keyRefused = apiKeyRefusal(failure, provider)
  // Adding tests the connection first; only a failed test stops it, and says what to fix.
  const testResult = failure instanceof RequestError && failure.problem.code === "INTEGRATION_TEST_FAILED" ? failure.problem.testResult : undefined
  const testFailure = testResult ? {
    unreachable: provider.endpoint ? "The extension’s code didn’t start. Check its settings, or its status in Extensions." : `Couldn’t reach ${provider.title}. Check its address and availability.`,
    invalidCredentials: `${provider.title} rejected the token. Check it and try again.`,
    incompatible: `This ${provider.title} is incompatible with this version of Haku.`,
    restrictedEndpoint: "Haku can’t use this address. Plain HTTP works only on your private network.",
  }[testResult] : null
  // An extension module says why it stopped, such as a setting it needs (HAK-363): shown under the failure.
  const testMessage = testResult && failure instanceof RequestError ? failure.problem.testMessage : undefined
  // A connection whose extension reads the household location can't work until the Owner sets one (HAK-363).
  const household = useHousehold()
  const needsLocation = provider.household && household.isSuccess && !household.data.location

  useEffect(() => { if (added) close.current?.focus() }, [added])
  // The fields are disabled while Haku tries the key, so it takes focus once they are back.
  useEffect(() => {
    if (busy || !focusKey.current) return
    focusKey.current = false
    document.querySelector<HTMLInputElement>(`[name="connection-setting-${provider.apiKey?.setting}"]`)?.focus()
  }, [busy, keyRefused, provider])

  function change(field: "name" | "endpoint" | "credential", value: string) {
    setConfig(current => ({ ...current, [field]: value }))
    create.reset()
    signIn.reset()
    setReturnedOutcome(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || added) return
    setSubmitted(true)
    if (!validUrl) return endpoint.current?.focus()
    if (!validCredential) return credential.current?.focus()
    const unset = invalidConnectionSetting(declared, settings)
    if (unset) return document.querySelector<HTMLInputElement>(`[name="connection-setting-${unset.key}"]`)?.focus()
    if (!validName) return name.current?.focus()
    pending.current = true
    setReturnedOutcome(undefined)
    try {
      if (signingIn) await signIn.mutateAsync({ provider: provider.id, endpoint: normalized.endpoint, name: config.name, allowDeviceControl })
      else await create.mutateAsync()
    } catch (error) {
      // The mutation renders its Problem Details.
      if (apiKeyRefusal(error, provider)) focusKey.current = true
    } finally {
      pending.current = false
    }
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} title={added ? "Integration added" : `Connect ${provider.title}`}
    icon={added ? undefined : <IconTile size={40} src={provider.iconUrl} icon={provider.icon} />}
    description={added ? `${added.name} is available in Integrations.`
      : provider.builtIn ? undefined : "Runs on your Haku server"}
    initialFocus={phone ? undefined : () => document.getElementById(formId)?.querySelector("input") ?? true} finalFocus={finalFocus} showCloseButton={!added}
    footer={added ? <>
      <Button ref={close} variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
      <Button variant="jade" render={<Link to={`/integrations/${added.id}`} />}>Open integration<StudioIcon icon={ArrowRight02Icon} /></Button>
    </> : <>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      {signingIn
        ? <Button variant="jade" type="submit" form={formId} loading={busy}>Sign in with {provider.title}<StudioIcon icon={ArrowUpRight01Icon} /></Button>
        : <Button variant="jade" type="submit" form={formId} loading={busy}>{busy ? "Testing…" : "Connect"}</Button>}
    </>}>
    {!added && <form id={formId} onSubmit={event => void submit(event)} className="grid gap-4" noValidate>
      {provider.guide && <a href={provider.guide} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-sm underline underline-offset-2">
        Setup guide<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" />
      </a>}
      {provider.address && <Field invalid={submitted && !validUrl}>
        <FieldLabel>Address</FieldLabel>
        <TestableAddress label="Address" value={config.endpoint} disabled={busy}
          run={typed => studioApi.testProviderAddress(provider, typed)}>
          <Input ref={endpoint} type="url" value={config.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder={provider.address.placeholder}
            maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={busy} required />
        </TestableAddress>
        {submitted && !validUrl && <FieldError match>Enter an address that starts with http:// or https://.</FieldError>}
      </Field>}
      {signingIn && <Field>
        <FieldLabel>Sign-in</FieldLabel>
        <FieldDescription>You’ll sign in on your {provider.title}, then come back here.</FieldDescription>
        {provider.token && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("token"); signIn.reset(); setReturnedOutcome(undefined) }}>Use an access token instead</Button>}
      </Field>}
      {asksToken && provider.token && <Field invalid={submitted && !validCredential}>
        <FieldLabel>{provider.token.label}</FieldLabel>
        <Input ref={credential} type="password" value={config.credential} onChange={event => change("credential", event.target.value)}
          autoComplete="off" maxLength={4096} disabled={busy} required />
        {submitted && !validCredential ? <FieldError match>Enter a valid token.</FieldError>
          : <FieldDescription>{provider.token.help}</FieldDescription>}
        {provider.signsInAtAddress && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("sign-in"); create.reset() }}>Sign in with {provider.title} instead</Button>}
      </Field>}
      {declared.length > 0 && <ConnectionSettingsFields declared={declared} values={settings} submitted={submitted} disabled={busy} provider={provider}
        keyRefused={keyRefused} onChange={(key, value) => { setSettings(current => ({ ...current, [key]: value })); create.reset() }} />}
      {controls && <Field>
        <FieldLabel className="flex w-full justify-between gap-3">
          Allow device control
          <Switch checked={allowDeviceControl} onCheckedChange={setAllowDeviceControl} disabled={busy} />
        </FieldLabel>
        <FieldDescription>People can use published controls on paired displays.</FieldDescription>
      </Field>}
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name <span className="text-haku-secondary">(optional)</span></FieldLabel>
        <Input ref={name} value={config.name} onChange={event => change("name", event.target.value)}
          maxLength={120} placeholder={provider.title} disabled={busy} />
        {submitted && !validName && <FieldError match>Use a name without control characters.</FieldError>}
      </Field>
      {needsLocation && <Alert variant="warning">
        <StudioIcon icon={CircleAlertIcon} aria-hidden /><AlertTitle>Set the household location first</AlertTitle>
        <AlertDescription>{provider.title} uses the household location, and it isn’t set yet.</AlertDescription>
        <AlertAction><Button variant="outline" size="sm" render={<Link to="/settings" />}>Set location</Button></AlertAction>
      </Alert>}
      {!keyRefused && (failure || testFailure || returnedOutcome) && <Alert variant="error" role="alert">
        <StudioIcon icon={CircleAlertIcon} aria-hidden /><AlertTitle>{testMessage && provider.endpoint
          ? "The extension’s code didn’t start." : testFailure ?? (failure ? problemMessage(failure) : returnedOutcome)}</AlertTitle>
        {testMessage && <AlertDescription>{testMessage}</AlertDescription>}
      </Alert>}
      <YouGet provider={provider} />
    </form>}
  </ResponsiveOverlay>
}
