import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  InformationCircleIcon as InfoIcon,
  Plug01Icon as PlugIcon,
  ReloadIcon as RefreshIcon,
  Search01Icon as SearchIcon,
  Alert02Icon as TriangleAlertIcon,
  ArrowLeft02Icon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useRef, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { ExtensionConnectionSection } from "./extension-connect"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { integrationKeys, refreshIntegrations, supportsControl, useIntegration, useIntegrationResources, useReconnectIntegration, useResourceShares } from "./data"
import {
  columnLabel, ConnectionStatus, IntegrationToolbar, kindLabel, lastContact, resourceCount, ResourceStatus,
  tableBodyClasses, tableClasses, tableHeadClasses,
} from "./integration-state"
import { IntegrationLifecycle } from "./integration-lifecycle"

export default function IntegrationDetail() {
  const { integrationId = "" } = useParams()
  // Malformed IDs never reach the Owner API.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(integrationId)) return <Unavailable />
  return <Detail key={integrationId} id={integrationId} />
}

function Unavailable() {
  return <LiveShell section="integrations" title="Integration" detail>
    <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Integration unavailable" description="This connection may have been retired."
      action={<Button variant="outline" render={<Link to="/integrations" />}>Back to Integrations<StudioIcon icon={ArrowLeft02Icon} /></Button>} />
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
  const desktop = useMediaQuery("(min-width: 1024px)")
  const phone = useMediaQuery("(width < 768px)")
  const catalog = useIntegrationResources(integration.id)
  const shares = useResourceShares()
  const [params, setParams] = useSearchParams()
  const [resourceSearch, setResourceSearch] = useState("")
  const [policyOpen, setPolicyOpen] = useState(false)
  const [policyTarget, setPolicyTarget] = useState<boolean | null>(null)
  const policyButton = useRef<HTMLButtonElement>(null)
  const reconnect = useReconnectIntegration(integration.id)
  const active = params.get("tab") === "resources" ? "resources" : "overview"
  const cap = [...new Set(catalog.data?.filter(resource => resource.availability !== "retired").flatMap(resource => resource.capabilities) ?? [])]
  const shareNames = [...(shares.byIntegration.get(integration.id) ?? [])].sort()
  const shareText = shares.error ? "Unavailable" : shares.pending ? "Loading…" : shareNames.join(", ") || "No Spaces"
  const policyAction = integration.allowDeviceControl ? "Turn off device control" : "Review device controls"
  const canChangePolicy = integration.allowDeviceControl || integration.kind === "home-assistant" ||
    (integration.kind === "external" && catalog.data?.some(supportsControl))

  return <LiveShell section="integrations" title={integration.name} detail>
    <header className="px-4 pt-4 pb-3 sm:px-6 lg:px-10 lg:pt-7">
      {!desktop && <nav aria-label="Breadcrumb" className="mb-2 text-xs text-haku-secondary">
        <Link to="/integrations" className="hover:underline">Integrations</Link><span aria-hidden className="ms-2">/</span>
      </nav>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{integration.name}</h1>
          <p className="mt-2 text-sm text-haku-secondary">{kindLabel[integration.kind]}</p>
        </div>
        {integration.enabled && <ActionMenu label="Integration actions">
          <MenuItem closeOnClick disabled={reconnect.isPending} onClick={() => reconnect.mutate()}>
            <StudioIcon icon={RefreshIcon} aria-hidden />Reconnect
          </MenuItem>
        </ActionMenu>}
      </div>
      {error && <Alert variant="error" className="mt-3">Couldn’t refresh connection status.</Alert>}
      {reconnect.isError && <Alert variant="error" className="mt-3">{problemMessage(reconnect.error)}</Alert>}
      {reconnect.isSuccess && <p className="mt-2 text-sm text-haku-secondary" role="status">Reconnect requested. Status updates when the provider responds.</p>}
    </header>

    <Tabs value={active} onValueChange={value => setParams(value === "resources" ? { tab: "resources" } : {}, { replace: true })}>
      <div className="mx-4 border-b border-haku-divider-subtle sm:mx-6 lg:mx-10">
        <TabsList variant="underline" aria-label="Integration details">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="resources">Resources</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="overview">
        <div className="grid items-start gap-5 px-4 pt-3 pb-8 sm:px-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:px-10">
          <DetailSection title="Connection" compact={phone} footer={<IntegrationLifecycle integration={integration} phone={phone} fallbackFocus={heading} />}>
            <dl>
              <DetailRow label="Status"><ConnectionStatus status={integration.status} /></DetailRow>
              <DetailRow label="Last contact">{lastContact(integration.lastGoodAt)}</DetailRow>
              <DetailRow label="Resources">{catalog.isError ? "Unavailable" : catalog.isPending ? "Loading…" : resourceCount(catalog.data)}</DetailRow>
              {cap.length > 0 && <DetailRow label="Capabilities" mono>{cap.join(", ")}</DetailRow>}
              <DetailRow label="Shared with">{shareText}</DetailRow>
            </dl>
            {(catalog.isError || shares.error) && <div className="px-4 py-3">
              <Button variant="outline" onClick={() => { void catalog.refetch(); void shares.refresh() }}><StudioIcon icon={RefreshIcon} />Retry resource details</Button>
            </div>}
          </DetailSection>
          <div className="grid gap-5">
          <DetailSection title="Device control" compact={phone}
            footer={canChangePolicy && <Button ref={policyButton} variant="outline"
              onClick={() => { setPolicyTarget(!integration.allowDeviceControl); setPolicyOpen(true) }}>{policyAction}</Button>}>
            <dl>
              <DetailRow label="Allow device control">
                <StatusBadge tone={integration.allowDeviceControl ? "positive" : "neutral"}>{integration.allowDeviceControl ? "On" : "Off"}</StatusBadge>
              </DetailRow>
            </dl>
            <p className="px-4 py-3 text-sm text-haku-secondary">{integration.kind === "http-json"
              ? "This connection supplies read-only measurements."
              : canChangePolicy ? "Shared resources can show state with device control off. Turning it on lets people use eligible controls on paired displays as soon as their resources report fresh state."
              : "Device control is available when a compatible resource is reported."}</p>
          </DetailSection>
            {integration.kind === "http-json" && <ExtensionConnectionSection integration={integration} compact={phone} />}
          </div>
        </div>
      </TabsPanel>
      <TabsPanel value="resources">
        <div className="px-4 pb-4 sm:px-6 lg:px-10">
          <IntegrationToolbar label="Search resources" search={resourceSearch} onSearch={setResourceSearch}
            refreshing={catalog.isFetching} onRefresh={() => { void catalog.refetch(); void shares.refresh() }} />
          {shares.error && <Alert variant="error" className="mt-4">Couldn’t load Space sharing. Refresh resources to try again.</Alert>}
        </div>
        {catalog.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading resources…</p>
          : catalog.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load resources" description={problemMessage(catalog.error)}
            action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={RefreshIcon} />Try again</Button>} />
          : <ResourceList resources={catalog.data ?? []} search={resourceSearch} clearSearch={() => setResourceSearch("")}
            shareLabel={id => shares.error ? "Unavailable" : shares.pending ? "Loading…" : shares.byResource.get(id)?.join(", ") || "No Spaces"} />}
      </TabsPanel>
    </Tabs>
    {policyTarget !== null && <PolicyDialog integration={integration} enabled={policyTarget} phone={phone}
      open={policyOpen} onOpenChange={setPolicyOpen} afterClose={() => setPolicyTarget(null)} finalFocus={() => policyButton.current} />}
  </LiveShell>
}

function ResourceList({ resources, search, clearSearch, shareLabel }: {
  resources: IntegrationResource[]
  search: string
  clearSearch: () => void
  shareLabel: (id: string) => string
}) {
  const visible = resources.filter(resource => `${resource.label} ${resource.capabilities.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => first.label.localeCompare(second.label))
  if (!resources.length) return <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="No resources yet"
    description="Resources will appear when the connection reports its catalog." />
  if (!visible.length) return <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No resources match your search"
    description="Search by name or capability." action={<Button variant="outline" onClick={clearSearch}>Clear search</Button>} />
  return <>
    <Table aria-label="Resources" render={<div className="hidden md:block" />} className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={`w-2/5 ps-6 lg:ps-10 ${columnLabel}`}>Resource</TableHead>
          <TableHead scope="col" className={columnLabel}>Capability</TableHead>
          <TableHead scope="col" className={columnLabel}>Shared with</TableHead>
          <TableHead scope="col" className={`pe-6 lg:pe-10 ${columnLabel}`}>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClasses}>
        {visible.map(resource => <TableRow key={resource.id}>
          <TableCell className="wrap-anywhere ps-6 whitespace-normal lg:ps-10">{resource.label}</TableCell>
          <TableCell className="wrap-anywhere font-mono text-xs whitespace-normal text-haku-secondary">{resource.capabilities.join(", ")}</TableCell>
          <TableCell className="wrap-anywhere whitespace-normal text-haku-secondary">{shareLabel(resource.id)}</TableCell>
          <TableCell className="pe-6 lg:pe-10"><ResourceStatus availability={resource.availability} /></TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
    <ul aria-label="Resources" className="px-4 md:hidden">
      {visible.map(resource => <li key={resource.id} className="flex min-h-16 items-center justify-between gap-3 border-b border-haku-divider-subtle py-2">
        <div className="min-w-0 wrap-anywhere">
          <p>{resource.label}</p>
          <p className="text-xs text-haku-secondary">{resource.capabilities.join(", ")} · {shareLabel(resource.id)}</p>
        </div>
        <ResourceStatus availability={resource.availability} />
      </li>)}
    </ul>
  </>
}

function PolicyDialog({ integration, enabled, phone, open, onOpenChange, afterClose, finalFocus }: {
  integration: Integration
  enabled: boolean
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  afterClose: () => void
  finalFocus: () => HTMLButtonElement | null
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
    description={enabled ? "Anyone at a paired display can use eligible published controls. Editors in shared Spaces can publish more."
      : "Published controls become read-only. Shared resources still show state and commands waiting to be sent are cancelled."}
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
