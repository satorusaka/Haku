import { AlertCircleIcon, ArrowLeft02Icon as ArrowLeftIcon, Plug01Icon as PlugIcon, ReloadIcon as RefreshIcon, TouchInteraction01Icon } from "@hugeicons/core-free-icons"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useLocation, useNavigate, useParams, useSearchParams, Link } from "react-router"
import type { Integration, IntegrationProvider } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { RuledSection } from "@/components/haku/ruled-section"
import { SearchField } from "@/components/haku/search-field"
import { SettingsRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { IconTile } from "@/features/extensions/extension-icon"
import { inset } from "@/features/extensions/updates"
import { LiveShell } from "@/features/live-shell"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { clearSignInDraft, readSignInReturn, signInOutcome, withoutSignInReturn } from "./address-sign-in"
import { ApiKeyDialog } from "./api-key"
import { supportsControl, useIntegration, useIntegrationResources, useProvider, useProviders, useReconnectIntegration } from "./data"
import { DeviceControlSwitch } from "./device-control"
import { useIntegrationConnection } from "./integration-connection"
import { IntegrationActions, useSignInAgain } from "./integration-lifecycle"
import { IntegrationOverview } from "./integration-overview"
import { ResourceList } from "./integration-resources"
import { IntegrationSettings } from "./integration-settings"
import { ConnectionStatus, SourceBadge, useKindLabel } from "./integration-state"
import { ReplacedNotice, type Replaced } from "./replaced-notice"
import { countKinds } from "./resource-kinds"

const connectedParent = { label: "Connected", to: "/integrations" }

export default function IntegrationDetail() {
  const { integrationId = "" } = useParams()
  // Malformed IDs never reach the Owner API.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(integrationId)) return <Unavailable />
  return <Detail key={integrationId} id={integrationId} />
}

function Unavailable() {
  return <LiveShell section="integrations" page="connected" parent={connectedParent} title="Integration" detail>
    <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Integration unavailable" description="This connection may have been retired."
      action={<Button variant="outline" render={<Link to="/integrations" />}>Back to Connected<StudioIcon icon={ArrowLeftIcon} /></Button>} />
  </LiveShell>
}

function Detail({ id }: { id: string }) {
  const integration = useIntegration(id)
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = Boolean(integration.data)
  useEffect(() => { if (ready) heading.current?.focus() }, [ready])
  if (isNotFound(integration.error)) return <Unavailable />
  if (!integration.data) return <LiveShell section="integrations" page="connected" parent={connectedParent} title="Integration" detail>
    {integration.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integration…</p>
      : <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load this integration" description={problemMessage(integration.error)}
        action={<Button variant="outline" onClick={() => void integration.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />}
  </LiveShell>
  return <IntegrationContent integration={integration.data} heading={heading} error={integration.error} />
}

/** What another page asks of this one: to say what Replace moved, or to open what fixes the sign-in. */
type Arrival = { replaced?: Replaced; fix?: boolean } | null

function IntegrationContent({ integration, heading, error }: {
  integration: Integration
  heading: React.RefObject<HTMLHeadingElement | null>
  error: Error | null
}) {
  const kindOf = useKindLabel()
  const desktop = useMediaQuery("(min-width: 1024px)")
  const phone = useMediaQuery("(width < 768px)")
  const catalog = useIntegrationResources(integration.id)
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState("")
  const [kind, setKind] = useState("")
  const [notice, setNotice] = useState("")
  const reconnect = useReconnectIntegration(integration.id)
  // What the provider declares gets its own tab (doc 12, HAK-390).
  const provider = useProvider(integration)
  const providers = useProviders()
  const declared = provider?.settings ?? []
  const connection = useIntegrationConnection(integration)
  const [replacingKey, setReplacingKey] = useState(false)
  const rotate = useRef<(() => void) | null>(null)
  // Read once on landing, then dropped from the history entry.
  const location = useLocation()
  const navigate = useNavigate()
  const [arrival] = useState(() => location.state as Arrival)
  useEffect(() => {
    const state = location.state as Arrival
    if (state?.replaced || state?.fix) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])
  const fixing = useRef(arrival?.fix === true)
  useEffect(() => {
    if (!fixing.current || !provider || !connection.data) return
    fixing.current = false
    if (provider.apiKey) setReplacingKey(true)
    else if (provider.token && !connection.data.signedIn) rotate.current?.()
  }, [provider, connection.data])
  const plainSettings = Object.fromEntries(Object.entries(connection.data?.settings ?? {}).flatMap(([key, saved]) => "value" in saved && saved.value ? [[key, saved.value]] : []))
  // Device control is a setting like any other (HAK-390): there whenever the connection has something to control.
  const controllable = provider?.controls || integration.allowDeviceControl || Boolean(catalog.data?.some(supportsControl))
  // Settings opened by its address stays open while it isn't known yet whether there are any: Overview would flash first.
  const undecided = params.get("tab") === "settings" && (providers.isPending || catalog.isPending)
  const hasSettings = declared.length > 0 || controllable || undecided
  const requested = params.get("tab") ?? "overview"
  const active = requested === "resources" || (requested === "settings" && hasSettings) ? requested : "overview"
  const openTab = (value: string) => setParams(value === "overview" ? {} : { tab: value }, { replace: true })
  // A list setting makes the resources (a bus stop per item), so an empty catalog points there.
  const listSetting = provider?.builtIn ? undefined : declared.find(setting => setting.type === "choices")
  const empty = listSetting ? { title: `No ${listSetting.label.toLowerCase()} yet`, action: "Open Settings", onAction: () => openTab("settings") } : undefined
  // Back from signing in at the provider's address: say how it went once, then drop it from the page's address.
  // An extension's sign-in reads its own outcome beside its Sign in button.
  const signsInHere = integration.kind !== "extension" || provider?.signsInAtAddress === true
  const [back] = useState(() => readSignInReturn(params))
  const returned = signsInHere ? back : null
  const signedIn = returned && signInOutcome(returned, provider?.title ?? "the provider")
  useEffect(() => {
    if (!signsInHere || !params.has("signIn")) return
    clearSignInDraft()
    setParams(withoutSignInReturn(params), { replace: true })
  }, [signsInHere, params, setParams])
  const kinds = countKinds(catalog.data ?? [])
  const total = kinds.reduce((sum, item) => sum + item.count, 0)
  const deviceControl = controllable && <RuledSection title="Device control">
    <SettingsRow icon={TouchInteraction01Icon} label="Allow from displays"><DeviceControlSwitch integration={integration} phone={phone} /></SettingsRow>
  </RuledSection>
  const notes = [
    arrival?.replaced && <ReplacedNotice key="replaced" replaced={arrival.replaced} />,
    signedIn && <Alert key="signed-in" variant={signedIn.ok ? "success" : "error"} role={signedIn.ok ? "status" : "alert"}>{signedIn.text}</Alert>,
    error && <Alert key="stale" variant="error">Couldn’t refresh connection status.</Alert>,
    reconnect.isError && <Alert key="reconnect" variant="error">{problemMessage(reconnect.error)}</Alert>,
  ].filter(Boolean)
  const message = notice || (reconnect.isSuccess ? "Reconnect requested." : "")

  return <LiveShell section="integrations" page="connected" parent={connectedParent} title={integration.name} detail>
    <div className="pb-10">
      <Problem integration={integration} provider={provider} reconnect={reconnect} onReplaceKey={() => setReplacingKey(true)}
        onRotate={() => rotate.current?.()} onOpenSettings={() => openTab("settings")} />
      <section aria-label="About" className={cn("border-b border-haku-divider-subtle py-6 lg:py-8", inset)}>
        {!desktop && <ParentCrumb to="/integrations" label="Connected" />}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
          <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
            <IconTile size={64} src={provider?.iconUrl ?? null} icon={provider?.icon} />
            <div className="min-w-0">
              <h1 ref={heading} tabIndex={-1} className="wrap-anywhere text-2xl leading-7 font-normal outline-none">{integration.name}</h1>
              {provider && !integration.name.includes(provider.title) && <p className="mt-0.5 text-sm text-haku-secondary">{provider.title}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5"><ConnectionStatus status={integration.status} apiKey={Boolean(provider?.apiKey)} /><SourceBadge builtIn={kindOf(integration) === "Built-in"} /></div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <IntegrationActions integration={integration} phone={phone} fallbackFocus={heading} reconnect={reconnect}
              offerReconnect={integration.status !== "offline"} onNotice={setNotice} rotateRef={rotate} />
          </div>
        </div>
        <p role="status" className={message ? "mt-4 text-sm text-haku-secondary" : "sr-only"}>{message}</p>
        {notes.length > 0 && <div className="mt-4 grid gap-3">{notes}</div>}
      </section>
      <Tabs value={active} onValueChange={value => openTab(String(value))} className="gap-0">
        <div className="border-b border-haku-divider-subtle px-4 sm:px-6 lg:px-[1.875rem]">
          <TabsList variant="underline" aria-label="Integration details">
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="resources">Resources{catalog.data ? ` · ${total.toLocaleString()}` : ""}</TabsTab>
            {hasSettings && <TabsTab value="settings">Settings</TabsTab>}
          </TabsList>
        </div>
        <TabsPanel value="overview" className="border-b border-haku-divider-subtle">
          <IntegrationOverview integration={integration} provider={provider} controllable={controllable} phone={phone} empty={empty}
            onOpenResources={id => { setKind(id ?? ""); openTab("resources") }} />
        </TabsPanel>
        <TabsPanel value="resources">
          <div className={cn("flex flex-wrap items-center gap-2 py-4", inset)}>
            <SearchField label="Search resources" value={search} onSearch={setSearch} className="min-w-0 flex-1 md:max-w-80" />
            <Button variant="outline" size="icon" loading={catalog.isFetching} onClick={() => void catalog.refetch()} aria-label="Refresh resources"><StudioIcon icon={RefreshIcon} aria-hidden /></Button>
            {kinds.length > 1 && <div role="group" aria-label="Kind" className="flex max-w-full gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] max-md:w-full">
              {[{ id: "", label: "All", count: undefined }, ...kinds].map(item => { const on = item.id === (kinds.some(each => each.id === kind) ? kind : ""); return <Button key={item.id} variant={on ? "secondary" : "ghost"} size="sm"
                aria-pressed={on} className={cn("shrink-0", !on && "text-haku-secondary")} onClick={() => setKind(item.id)}>{item.label}
                {item.count !== undefined && <span className="font-mono text-xs text-haku-tertiary tabular-nums">{item.count}</span>}</Button> })}
            </div>}
          </div>
          {catalog.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading resources…</p>
            : catalog.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load resources" description={problemMessage(catalog.error)}
              action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />
            : <ResourceList integration={integration} resources={catalog.data} search={search} kind={kind} phone={phone}
              clearSearch={() => { setSearch(""); setKind("") }} empty={empty} />}
        </TabsPanel>
        {hasSettings && <TabsPanel value="settings">
          {/* Waits for the providers too: drawing device control before they load would replace its switch, and close what it opened. */}
          {providers.isPending || (undecided && !declared.length && !controllable) || (declared.length > 0 && connection.isPending) ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading settings…</p>
            : !declared.length || !provider ? deviceControl
            : connection.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load settings" description={problemMessage(connection.error)}
              action={<Button variant="outline" onClick={() => void connection.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />
            : <IntegrationSettings integration={integration} declared={declared} title={provider.builtIn ? integration.name : provider.title}
              provider={provider} saved={connection.data?.settings} resources={catalog.data} phone={phone}>{deviceControl}</IntegrationSettings>}
        </TabsPanel>}
      </Tabs>
    </div>
    {provider?.apiKey && <ApiKeyDialog integration={integration} provider={provider} values={plainSettings} phone={phone}
      open={replacingKey} onOpenChange={setReplacingKey} finalFocus={() => heading.current} />}
  </LiveShell>
}

/** Across the top while the connection is broken: what is wrong, the provider's reason, and the one way to fix it. */
function Problem({ integration, provider, reconnect, onReplaceKey, onRotate, onOpenSettings }: {
  integration: Integration; provider: IntegrationProvider | undefined; reconnect: ReturnType<typeof useReconnectIntegration>
  onReplaceKey: () => void; onRotate: () => void; onOpenSettings: () => void
}) {
  const signIn = useSignInAgain(integration)
  const { status } = integration
  if (status !== "offline" && status !== "invalidCredentials" && status !== "incompatible") return null
  const name = provider?.title ?? integration.name
  const button = (label: string, onClick: () => void, loading = false): ReactNode => <Button variant="jade" loading={loading} onClick={onClick}>{label}</Button>
  const [title, fix] = status === "offline" ? [`Couldn’t reach ${integration.name}`, button("Reconnect", () => reconnect.mutate(), reconnect.isPending)]
    : status === "incompatible" ? [`This ${name} doesn’t work with this version of Haku`, null]
    : provider?.apiKey ? [`${name} refused the API key`, button("Replace key", onReplaceKey)]
    : signIn.available ? [`${name} ended the sign-in`, button("Sign in again", signIn.start, signIn.pending)]
    : provider?.token ? [`${name} refused the token`, button("Rotate token", onRotate)]
    : [`${name} refused the sign-in`, provider?.settings.some(setting => setting.secret) ? button("Open Settings", onOpenSettings) : null]
  return <div role="alert" className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-destructive/6 py-4", inset)}>
    <StudioIcon icon={AlertCircleIcon} aria-hidden className="size-5 shrink-0 text-destructive-foreground" />
    <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">{title}</p>
      {integration.problem && <p className="text-sm text-haku-secondary">{integration.problem}</p>}</div>
    {fix}
  </div>
}
