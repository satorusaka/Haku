import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import {
  InformationCircleIcon as InfoIcon,
  Plug01Icon as PlugIcon,
  ReloadIcon as RefreshIcon,
  Search01Icon as SearchIcon,
  Alert02Icon as TriangleAlertIcon,
  ArrowLeft02Icon as ArrowLeftIcon,
  TouchInteraction01Icon,
  ArrowDataTransferHorizontalIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useRef, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router"
import { studioApi, type Integration, type IntegrationResource } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { EmptyState } from "@/components/haku/empty-state"
import { ActionMenu } from "@/components/haku/action-menu"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { MenuItem } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { SettingsRow, SettingsSection } from "@/components/haku/settings-card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { useInstalledExtensions } from "@/features/extensions/data"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { integrationKeys, refreshIntegrations, supportsControl, useIntegration, useIntegrationReplacement, useProvider, useIntegrationResources, useReconnectIntegration, useSetResourceColor, useSetResourceEnabled } from "./data"
import { CalendarColorMenu } from "./calendar-color"
import {
  columnLabel, ConnectionStatus, withParts, IntegrationToolbar, useKindLabel, lastContact, resourceCount, ResourceStatus,
  tableBodyClasses, tableClasses, tableHeadClasses,
} from "./integration-state"
import { IntegrationAddressRow, useIntegrationConnection } from "./integration-connection"
import { ApiKeyDialog, ApiKeyProblem } from "./api-key"
import { IntegrationSettings } from "./integration-settings"
import { IntegrationLifecycle } from "./integration-lifecycle"
import { RuntimeStatusSection } from "./runtime-status"
import { AccessSection } from "./access-section"
import { clearSignInDraft, readSignInReturn, signInOutcome, withoutSignInReturn } from "./address-sign-in"
import { ReplacedNotice, type Replaced } from "./replaced-notice"
import { usedBy } from "./replacement-choices"

export default function IntegrationDetail() {
  const { integrationId = "" } = useParams()
  // Malformed IDs never reach the Owner API.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(integrationId)) return <Unavailable />
  return <Detail key={integrationId} id={integrationId} />
}

function Unavailable() {
  return <LiveShell section="integrations" title="Integration" detail>
    <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Integration unavailable" description="This connection may have been retired."
      action={<Button variant="outline" render={<Link to="/integrations" />}>Back to Integrations<StudioIcon icon={ArrowLeftIcon} /></Button>} />
  </LiveShell>
}

function Detail({ id }: { id: string }) {
  const integration = useIntegration(id)
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = Boolean(integration.data)
  useEffect(() => { if (ready) heading.current?.focus() }, [ready])
  if (isNotFound(integration.error)) return <Unavailable />
  if (!integration.data) return <LiveShell section="integrations" title="Integration" detail>
    {integration.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integration…</p>
      : <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load this integration" description={problemMessage(integration.error)}
        action={<Button variant="outline" onClick={() => void integration.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />}
  </LiveShell>
  return <IntegrationContent integration={integration.data} heading={heading} error={integration.error} />
}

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
  const [resourceSearch, setResourceSearch] = useState("")
  const [policyOpen, setPolicyOpen] = useState(false)
  const [policyTarget, setPolicyTarget] = useState<boolean | null>(null)
  const policySwitch = useRef<HTMLElement>(null)
  const reconnect = useReconnectIntegration(integration.id)
  // What the provider declares gets its own tab (doc 12, HAK-390).
  const provider = useProvider(integration)
  const declared = provider?.settings ?? []
  const usage = useIntegrationReplacement(integration.id, null)
  // Landing here from Replace: say what moved once, then drop it from the history entry.
  const location = useLocation()
  const navigate = useNavigate()
  const [replaced] = useState(() => (location.state as { replaced?: Replaced } | null)?.replaced)
  useEffect(() => {
    if ((location.state as { replaced?: Replaced } | null)?.replaced) navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location, navigate])
  const connection = useIntegrationConnection(integration)
  const [replacingKey, setReplacingKey] = useState(false)
  const plainSettings = Object.fromEntries(Object.entries(connection.data?.settings ?? {}).flatMap(([key, saved]) => "value" in saved && saved.value ? [[key, saved.value]] : []))
  // Device control is a setting like any other (HAK-390): there whenever the connection has something to control.
  const controllable = provider?.controls || integration.allowDeviceControl ||
    Boolean(catalog.data?.some(supportsControl))
  const tabs = ["overview", ...declared.length || controllable ? ["settings"] : [], "resources"]
  const requested = params.get("tab") ?? "overview"
  const active = tabs.includes(requested) ? requested : "overview"
  const openTab = (value: string) => setParams(value === "overview" ? {} : { tab: value }, { replace: true })
  // A list setting makes the resources (a bus stop per item), so an empty catalog points there.
  const listSetting = provider?.builtIn ? undefined : declared.find(setting => setting.type === "choices")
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
  const cap = [...new Set(catalog.data?.filter(resource => resource.availability !== "retired").flatMap(resource => resource.capabilities) ?? [])]
  // On the Settings tab, device control is one more settings row (HAK-390). The switch still asks first.
  const deviceControlSetting = <SettingsSection title="Device control">
    <SettingsRow icon={TouchInteraction01Icon} label="Allow device control" note="Lets people use controls on paired displays.">
      <Switch ref={policySwitch} aria-label="Device control" checked={integration.allowDeviceControl}
        onCheckedChange={checked => { setPolicyTarget(checked === true); setPolicyOpen(true) }} />
    </SettingsRow>
  </SettingsSection>

  return <LiveShell section="integrations" title={integration.name} detail>
    <header className="px-4 pt-4 pb-3 sm:px-6 lg:px-10 lg:pt-7">
      {!desktop && <ParentCrumb to="/integrations" label="Integrations" />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{integration.name}</h1>
          <p className="mt-2 text-sm text-haku-secondary">{kindOf(integration)}</p>
        </div>
        <ActionMenu label="Integration actions">
          {integration.enabled && <MenuItem closeOnClick disabled={reconnect.isPending} onClick={() => reconnect.mutate()}>
            <StudioIcon icon={RefreshIcon} aria-hidden />Reconnect
          </MenuItem>}
          <MenuItem render={<Link to={`/integrations/${integration.id}/replace`} />}>
            <StudioIcon icon={ArrowDataTransferHorizontalIcon} aria-hidden />Replace with another…
          </MenuItem>
        </ActionMenu>
      </div>
      {replaced && <ReplacedNotice replaced={replaced} />}
      {signedIn && <Alert variant={signedIn.ok ? "success" : "error"} className="mt-3" role={signedIn.ok ? "status" : "alert"}>{signedIn.text}</Alert>}
      <ApiKeyProblem integration={integration} provider={provider} onReplace={() => setReplacingKey(true)} />
      {error && <Alert variant="error" className="mt-3">Couldn’t refresh connection status.</Alert>}
      {reconnect.isError && <Alert variant="error" className="mt-3">{problemMessage(reconnect.error)}</Alert>}
      {reconnect.isSuccess && <p className="mt-2 text-sm text-haku-secondary" role="status">Reconnect requested. Status updates when the provider responds.</p>}
    </header>

    <Tabs value={active} onValueChange={value => openTab(String(value))}>
      <div className="mx-4 border-b border-haku-divider-subtle sm:mx-6 lg:mx-10">
        <TabsList variant="underline" aria-label="Integration details">
          <TabsTab value="overview">Overview</TabsTab>
          {declared.length > 0 && <TabsTab value="settings">Settings</TabsTab>}
          <TabsTab value="resources">Resources</TabsTab>
          {/* HAK-264: the kinds this integration raises, with Send test. Disabled until the v3 cutover. */}
          <TabsTab value="events" disabled title="With SDK v3">Events</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="overview">
        {/* Access sits beside the two cards on a wide screen, and between them on a narrow one. */}
        <div className="grid max-w-3xl items-start gap-5 px-4 pt-3 pb-8 sm:px-6 lg:px-10 xl:max-w-none xl:grid-cols-[minmax(0,43rem)_minmax(0,22rem)] xl:grid-rows-[auto_1fr]">
          <DetailSection title="Connection" compact={phone} footer={<IntegrationLifecycle integration={integration} phone={phone} fallbackFocus={heading} />}>
            <dl>
              <DetailRow label="Status"><ConnectionStatus status={integration.status} /></DetailRow>
              <DetailRow label="Last contact">{lastContact(integration.lastGoodAt)}</DetailRow>
              <IntegrationAddressRow integration={integration} provider={provider} />
              <DetailRow label="Resources">{catalog.isError ? "Unavailable" : catalog.isPending ? "Loading…" : resourceCount(catalog.data)}</DetailRow>
              <DetailRow label="Used by">{usage.data ? usedBy(usage.data) ?? "Nothing yet" : usage.isError ? "Unavailable" : "Loading…"}</DetailRow>
              {integration.resourcesOmitted ? <DetailRow label="Left out">
                {`${integration.resourcesOmitted} over the 10,000-resource limit`}
              </DetailRow> : null}
              {cap.length > 0 && <DetailRow label="Capabilities" mono>{cap.join(", ")}</DetailRow>}
              {provider?.credit && <DetailRow label="Data from">
                <a className="underline underline-offset-2" href={provider.credit.url} target="_blank" rel="noreferrer">{provider.credit.label}</a>
              </DetailRow>}
              {integration.extensionId && provider && !provider.builtIn && <LinkedExtension id={integration.extensionId} />}
              {integration.rejectedReports ? <DetailRow label="Rejected reports">
                {`${integration.rejectedReports} since the server started. The extension sent data that doesn’t match its capability.`}
              </DetailRow> : null}
              <DetailRow label="Available to">Every Space</DetailRow>
            </dl>
            {catalog.isError && <div className="px-4 py-3">
              <Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={RefreshIcon} />Retry resource details</Button>
            </div>}
          </DetailSection>
          {integration.kind === "extension" && <>
            <AccessSection integration={integration} compact={phone} />
            <RuntimeStatusSection integration={integration} provider={provider} compact={phone} />
          </>}
        </div>
      </TabsPanel>
      {!declared.length && controllable && <TabsPanel value="settings">
        <div className="grid max-w-3xl gap-6 px-4 pt-4 pb-8 sm:px-6 lg:px-10">{deviceControlSetting}</div>
      </TabsPanel>}
      {declared.length > 0 && provider && <TabsPanel value="settings">
        {connection.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading settings…</p>
          : connection.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load settings" description={problemMessage(connection.error)}
            action={<Button variant="outline" onClick={() => void connection.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />
          : <IntegrationSettings integration={integration} declared={declared} title={provider.builtIn ? integration.name : provider.title}
            provider={provider} saved={connection.data?.settings} resources={catalog.data} phone={phone}>
            {controllable && deviceControlSetting}
          </IntegrationSettings>}
      </TabsPanel>}
      <TabsPanel value="resources">
        <div className="px-4 pb-4 sm:px-6 lg:px-10">
          <IntegrationToolbar label="Search resources" search={resourceSearch} onSearch={setResourceSearch}
            refreshing={catalog.isFetching} onRefresh={() => void catalog.refetch()} />
          <p className="mt-3 text-sm text-haku-secondary">{editorReach} Disable a resource to keep it out of widget pickers and off every display.
            {catalog.data?.some(resource => resource.color) ? " A calendar's swatch sets its colour in every widget." : ""}</p>
        </div>
        {catalog.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading resources…</p>
          : catalog.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load resources" description={problemMessage(catalog.error)}
            action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />
          : <ResourceList integration={integration} resources={catalog.data ?? []} search={resourceSearch} phone={phone}
            clearSearch={() => setResourceSearch("")}
            empty={listSetting ? { title: `No ${listSetting.label.toLowerCase()} yet`, action: "Open Settings", onAction: () => openTab("settings") } : undefined} />}
      </TabsPanel>
    </Tabs>
    {provider?.apiKey && <ApiKeyDialog integration={integration} provider={provider} values={plainSettings} phone={phone}
      open={replacingKey} onOpenChange={setReplacingKey} finalFocus={() => heading.current} />}
    {policyTarget !== null && <PolicyDialog integration={integration} enabled={policyTarget} phone={phone}
      open={policyOpen} onOpenChange={setPolicyOpen} afterClose={() => setPolicyTarget(null)} finalFocus={() => policySwitch.current} />}
  </LiveShell>
}

const editorReach = "Editors can use every enabled resource on displays in their Spaces."

const widgetCount = (count: number | undefined) => count === undefined ? "—" : count === 1 ? "1 widget" : `${count} widgets`

const byLabel = new Intl.Collator()
const rowsAtOnce = 200
/** A switch's hidden checkbox is fixed to the screen, and hundreds of those make every scroll slow, so each stays in its row. */
const scrollsQuickly = "[&_input]:absolute!"

/** Sits after the rows drawn so far and asks for more before the reader gets there. */
function MoreRows({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useRef(onNear)
  useEffect(() => { near.current = onNear })
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.at(-1)!.isIntersecting) near.current() },
      { root: ref.current!.closest("[data-slot=scroll-area-viewport]"), rootMargin: "200% 0px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} aria-hidden="true" className="h-px" />
}

export function ResourceList({ integration, resources, search, clearSearch, phone, empty }: {
  integration: Integration
  resources: IntegrationResource[]
  search: string
  clearSearch: () => void
  phone: boolean
  /** What an empty catalog says when the resources come from a setting. */
  empty?: { title: string; action: string; onAction: () => void }
}) {
  const toggle = useSetResourceEnabled(integration.id)
  const recolor = useSetResourceColor()
  const [confirming, setConfirming] = useState<IntegrationResource | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // The table and the phone list each render a switch; focus returns to the one on screen.
  const switches = useRef(new Map<string, Set<HTMLElement>>())
  const visible = resources.filter(resource => `${resource.label} ${resource.capabilities.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => byLabel.compare(first.label, second.label))
  const all = withParts(visible)
  // A catalog can be 10,000 long (HAK-561), so rows are drawn as they near the screen; search still covers them all.
  const [drawn, setDrawn] = useState(rowsAtOnce)
  const rows = typeof IntersectionObserver === "undefined" ? all : all.slice(0, drawn)
  // Under its device, a part reads by its own name: "Fan mode" rather than "Bedroom AC · Fan mode".
  const byId = new Map(resources.map(resource => [resource.id, resource]))
  const shown = ({ resource, part }: { resource: IntegrationResource; part: boolean }) => {
    const prefix = part && resource.partOf ? `${byId.get(resource.partOf)?.label} · ` : ""
    return prefix && resource.label.startsWith(prefix) ? resource.label.slice(prefix.length) : resource.label
  }
  if (!resources.filter(resource => resource.availability !== "retired").length && empty) return <EmptyState icon={<StudioIcon icon={PlugIcon} />}
    title={empty.title} action={<Button variant="outline" onClick={empty.onAction}>{empty.action}</Button>} />
  if (!resources.length) return <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="No resources yet"
    description="Resources will appear when the connection reports its catalog." />
  if (!visible.length) return <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No resources match your search"
    description="Search by name or capability." action={<Button variant="outline" onClick={clearSearch}>Clear search</Button>} />

  function change(resource: IntegrationResource, enabled: boolean) {
    if (enabled) toggle.mutate({ resourceId: resource.id, enabled })
    else { toggle.reset(); setConfirming(resource); setConfirmOpen(true) }
  }
  const control = (resource: IntegrationResource) => resource.availability === "retired" ? null
    : <Switch aria-label={`Enable ${resource.label}`} checked={resource.enabled}
      disabled={toggle.isPending && toggle.variables?.resourceId === resource.id}
      ref={element => {
        if (!element) return
        const set = switches.current.get(resource.id) ?? new Set<HTMLElement>()
        set.add(element)
        switches.current.set(resource.id, set)
        return () => { set.delete(element) }
      }}
      onCheckedChange={enabled => change(resource, enabled)} />
  // A calendar's colour in every widget (HAK-371): a swatch beside its name opens the palette.
  const named = (row: { resource: IntegrationResource; part: boolean }) => {
    const { resource } = row
    if (!resource.color || resource.availability === "retired") return shown(row)
    return <span className="-ms-1.5 flex items-center gap-1">
      <CalendarColorMenu label={resource.label} state={{ color: resource.color, automaticColor: resource.automaticColor, colorChosen: resource.colorChosen }}
        disabled={recolor.isPending && recolor.variables?.resourceId === resource.id}
        onChange={color => recolor.mutate({ integrationId: integration.id, resourceId: resource.id, color })} />
      <span className="min-w-0">{shown(row)}</span>
    </span>
  }
  const status = (resource: IntegrationResource) => resource.enabled || resource.availability === "retired"
    ? <ResourceStatus availability={resource.availability} /> : <StatusBadge tone="neutral">Disabled</StatusBadge>

  return <>
    {recolor.isError && <Alert variant="error" className="mx-4 mb-3 sm:mx-6 lg:mx-10">{problemMessage(recolor.error)}</Alert>}
    {toggle.isError && !confirmOpen && <Alert variant="error" className="mx-4 mb-3 sm:mx-6 lg:mx-10">{problemMessage(toggle.error)}</Alert>}
    <Table aria-label="Resources" render={<div className="hidden md:block" />} className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={`w-2/5 ps-6 lg:ps-10 ${columnLabel}`}>Resource</TableHead>
          <TableHead scope="col" className={columnLabel}>Capability</TableHead>
          <TableHead scope="col" className={columnLabel}>Used by</TableHead>
          <TableHead scope="col" className={columnLabel}>Status</TableHead>
          <TableHead scope="col" className={`pe-6 text-end lg:pe-10 ${columnLabel}`}>Enabled</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={`${tableBodyClasses} ${scrollsQuickly}`}>
        {rows.map(row => { const { resource, part } = row; return <TableRow key={resource.id} data-disabled={!resource.enabled || undefined} data-part={part || undefined}>
          <TableCell className={`wrap-anywhere whitespace-normal ${part ? "ps-10 lg:ps-14" : "ps-6 lg:ps-10"} ${resource.enabled ? "" : "text-haku-secondary"}`}>{named(row)}</TableCell>
          <TableCell className="wrap-anywhere font-mono text-xs whitespace-normal text-haku-secondary">{resource.capabilities.join(", ")}</TableCell>
          <TableCell className="text-haku-secondary">{widgetCount(resource.publishedWidgetCount)}</TableCell>
          <TableCell>{status(resource)}</TableCell>
          <TableCell className="pe-6 text-end lg:pe-10">{control(resource)}</TableCell>
        </TableRow> })}
      </TableBody>
    </Table>
    <ul aria-label="Resources" className={`px-4 md:hidden ${scrollsQuickly}`}>
      {rows.map(row => { const { resource, part } = row; return <li key={resource.id} data-part={part || undefined}
        className={`relative flex min-h-16 items-center justify-between gap-3 border-b border-haku-divider-subtle py-2 ${part ? "ps-4" : ""}`}>
        <div className="min-w-0 wrap-anywhere">
          <div className={resource.enabled ? undefined : "text-haku-secondary"}>{named(row)}</div>
          <p className="text-xs text-haku-secondary">{resource.capabilities.join(", ")} · {widgetCount(resource.publishedWidgetCount)}</p>
          <div className="mt-1">{status(resource)}</div>
        </div>
        {control(resource)}
      </li> })}
    </ul>
    {rows.length < all.length && <MoreRows key={rows.length} onNear={() => setDrawn(count => count + rowsAtOnce)} />}
    {confirming && <DisableResourceDialog resource={confirming} phone={phone} open={confirmOpen} onOpenChange={setConfirmOpen}
      pending={toggle.isPending} error={toggle.error}
      onConfirm={() => toggle.mutate({ resourceId: confirming.id, enabled: false }, { onSuccess: () => setConfirmOpen(false) })}
      afterClose={() => setConfirming(null)} finalFocus={() => [...switches.current.get(confirming.id) ?? []].find(element => element.checkVisibility()) ?? null} />}
  </>
}

function DisableResourceDialog({ resource, phone, open, onOpenChange, pending, error, onConfirm, afterClose, finalFocus }: {
  resource: IntegrationResource
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  pending: boolean
  error: Error | null
  onConfirm: () => void
  afterClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const title = useRef<HTMLSpanElement>(null)
  const count = resource.publishedWidgetCount ?? 0
  const cancel = <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
  const confirm = <Button variant="destructive-outline" loading={pending} onClick={onConfirm}>Disable resource</Button>
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) afterClose() }} finalFocus={finalFocus}
    title={<span ref={title} tabIndex={-1} className="outline-none">Disable {resource.label}?</span>}
    description="It disappears from widget pickers in every Space, and its controls stop working."
    initialFocus={title}
    footer={phone ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}>
    <div className="grid gap-4">
      <p className="text-sm">{count
        ? `${widgetCount(count)} on published displays ${count === 1 ? "uses" : "use"} this resource. ${count === 1 ? "It shows" : "They show"} as unavailable until you enable it again.`
        : "No published widgets use this resource."}</p>
      <Alert variant="info">
        <StudioIcon icon={InfoIcon} aria-hidden />
        <AlertTitle>Nothing to republish.</AlertTitle>
        <AlertDescription>Enabling it again restores those widgets on their displays.</AlertDescription>
      </Alert>
      {error && <Alert variant="error">{problemMessage(error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}

function PolicyDialog({ integration, enabled, phone, open, onOpenChange, afterClose, finalFocus }: {
  integration: Integration
  enabled: boolean
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  afterClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const client = useQueryClient()
  const pending = useRef(false)
  const title = useRef<HTMLSpanElement>(null)
  const impact = useQuery({
    queryKey: integrationKeys.impact(integration.id),
    queryFn: ({ signal }) => studioApi.integrationWriteImpact(integration.id, signal),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  })
  const change = useMutation({
    mutationFn: () => studioApi.setIntegrationWritePolicy(integration.id, enabled),
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: integrationKeys.detail(result.id) })
      client.setQueryData(integrationKeys.detail(result.id), result)
      void client.invalidateQueries({ queryKey: integrationKeys.resources(result.id) })
      void refreshIntegrations(client)
      onOpenChange(false)
    },
    onSettled: () => { pending.current = false },
  })
  const action = enabled ? "Allow device control" : "Turn off device control"
  const cancel = <Button variant="ghost" disabled={change.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
  const confirm = <Button variant={enabled ? "jade" : "destructive-outline"} loading={change.isPending}
    disabled={enabled && (!impact.isSuccess || impact.isFetching)} onClick={() => {
      if (pending.current) return
      pending.current = true
      change.mutate()
    }}>{action}</Button>

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) afterClose() }} finalFocus={finalFocus}
    title={<span ref={title} tabIndex={-1} className="outline-none">{action} for {integration.name}?</span>}
    description={enabled ? "Anyone at a paired display can use eligible published controls. Editors can publish more for any enabled resource."
      : "Published controls become read-only. Resources still show state and commands waiting to be sent are cancelled."}
    initialFocus={title}
    footer={phone ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}>
    <div className="grid gap-4">
      {impact.isFetching && <p role="status" className="flex items-center gap-2"><Spinner />Checking published controls…</p>}
      {impact.isError && <div className="grid gap-2">
        <Alert variant="error">Couldn’t load the affected controls.</Alert>
        <Button variant="outline" className="justify-self-start" onClick={() => void impact.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>
      </div>}
      {impact.isSuccess && !impact.isFetching && (impact.data.length ? <ul aria-label="Affected displays">
        {impact.data.map(display => <li key={display.id} className="border-b border-haku-divider-subtle py-3">
          <p className="font-medium">{display.displayName} <span className="text-xs font-normal text-haku-secondary">· {display.spaceName}</span></p>
          <p className="text-sm text-haku-secondary">{display.controls.map(control => control.resourceLabel).join(", ")}</p>
        </li>)}
      </ul> : <p className="text-sm text-haku-secondary">No published controls currently use this connection.</p>)}
      <Alert variant={enabled ? "info" : "warning"}>
        {enabled ? <StudioIcon icon={InfoIcon} aria-hidden /> : <StudioIcon icon={TriangleAlertIcon} aria-hidden />}
        <AlertTitle>{enabled ? "Nothing to republish." : "You can turn it back on at any time."}</AlertTitle>
        <AlertDescription>{enabled ? "Eligible controls turn on once their resources report fresh state." : "Displays update without republishing."}</AlertDescription>
      </Alert>
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}

/** The installed extension a connection runs. */
function LinkedExtension({ id }: { id: string }) {
  const extension = useInstalledExtensions().data?.find(item => item.id === id)
  return <DetailRow label="Extension">{extension
    ? <Link className="underline underline-offset-2" to={`/extensions/${extension.repository}`}>{extension.manifest.title}</Link>
    : "Not installed"}</DetailRow>
}
