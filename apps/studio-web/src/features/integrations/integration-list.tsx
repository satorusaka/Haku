import {
  ArrowDown02Icon as ArrowDownIcon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  ArrowUp02Icon as ArrowUpIcon,
  FilterIcon,
  Plug01Icon as PlugIcon,
  ReloadIcon,
  Search01Icon as SearchIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useQueries } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import type { Integration, IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LiveShell } from "@/features/live-shell"
import { resourcesQuery, supportsControl, useIntegrations, useReconnectIntegration, useResourceShares } from "./data"
import {
  columnLabel, ConnectionStatus, IntegrationToolbar, kindLabel, lastContact, resourceCount, statusLabel,
  tableBodyClasses, tableClasses, tableHeadClasses,
} from "./integration-state"

const addPath = "/integrations/new"
const detailPath = (id: string) => `/integrations/${id}`

function controlLabel(integration: Integration, resources: IntegrationResource[] | undefined) {
  if (integration.allowDeviceControl) return "Allowed"
  if (integration.kind === "http-json") return "Read-only"
  if (resources?.length && !resources.some(supportsControl)) return "No supported actions"
  return "Read-only"
}

export default function IntegrationList() {
  const integrations = useIntegrations()
  const [params, setParams] = useSearchParams()
  const [sort, setSort] = useState<"ascending" | "descending">("ascending")
  const [peekId, setPeekId] = useState<string | null>(null)
  const [peekOpen, setPeekOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const openDetails = useRef(false)
  const navigate = useNavigate()
  const items = integrations.data ?? []
  const resources = useQueries({ queries: items.map(item => resourcesQuery(item.id)) })
  const shares = useResourceShares()
  const rows = items.map((item, index) => ({ item, catalog: resources[index]! }))
  const search = params.get("q") ?? ""
  const status = params.get("status") ?? ""
  const activeStatus = Object.hasOwn(statusLabel, status) ? status : ""
  const visible = rows.filter(({ item }) => (!activeStatus || activeStatus === item.status)
    && `${item.name} ${kindLabel[item.kind]}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => (sort === "ascending" ? 1 : -1) * first.item.name.localeCompare(second.item.name))
  const peek = rows.find(row => row.item.id === peekId)

  function setFilter(key: "q" | "status", value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function refresh() {
    void integrations.refetch()
    void shares.refresh()
    for (const catalog of resources) void catalog.refetch()
  }

  function add(className?: string) {
    return <Button variant="jade" className={className} render={<Link to={addPath} />}>
      Add integration<StudioIcon icon={ArrowRight02Icon} />
    </Button>
  }

  return <LiveShell section="integrations" title="Integrations">
    <PageHeader title="Integrations" description={<p>Services that supply values and actions. Each connection is its own integration.</p>}>
      {(items.length > 0 || !integrations.isSuccess) && <IntegrationToolbar label="Search integrations" search={search} onSearch={value => setFilter("q", value)}
        refreshing={integrations.isFetching} onRefresh={refresh} action={add("ms-auto")}
        filter={<Menu>
          <MenuTrigger render={<Button variant="outline" size="icon" aria-label="Filter by status" aria-pressed={Boolean(activeStatus)} />}>
            <StudioIcon icon={FilterIcon} aria-hidden />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuRadioGroup value={activeStatus} onValueChange={value => setFilter("status", value)}>
              <MenuRadioItem value="" closeOnClick>All statuses</MenuRadioItem>
              {Object.entries(statusLabel).map(([value, label]) => <MenuRadioItem key={value} value={value} closeOnClick>{label}</MenuRadioItem>)}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>} />}
    </PageHeader>
    {integrations.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integrations…</p>
      : integrations.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load integrations" description={problemMessage(integrations.error)}
        action={<Button variant="outline" onClick={refresh}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
      : !items.length ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="No integrations yet"
        description="Add a connection to bring resources into Haku." action={add()} />
      : !visible.length ? <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No integrations match your filters"
        description="Check the spelling or clear the filters."
        action={<Button variant="outline" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} />
      : <>
        <Table aria-label="Integrations" render={<div className="hidden md:block" />} className={tableClasses}>
          <TableHeader className={tableHeadClasses}>
            <TableRow>
              <TableHead scope="col" aria-sort={sort} className="w-2/5 ps-6 lg:ps-10">
                <Button variant="ghost" size="sm" className={`-ms-2.5 ${columnLabel}`}
                  onClick={() => setSort(value => value === "ascending" ? "descending" : "ascending")}>
                  Name {sort === "ascending" ? <StudioIcon icon={ArrowUpIcon} aria-hidden /> : <StudioIcon icon={ArrowDownIcon} aria-hidden />}
                </Button>
              </TableHead>
              <TableHead scope="col" className={columnLabel}>Kind</TableHead>
              <TableHead scope="col" className={columnLabel}>Resources</TableHead>
              <TableHead scope="col" className={`hidden lg:table-cell ${columnLabel}`}>Device control</TableHead>
              <TableHead scope="col" className={`pe-6 lg:pe-10 ${columnLabel}`}>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={tableBodyClasses}>
            {visible.map(({ item, catalog }) => <TableRow key={item.id}>
              <TableCell className="ps-6 whitespace-normal lg:ps-10">
                <Link className="block wrap-anywhere hover:underline" to={detailPath(item.id)}>{item.name}</Link>
              </TableCell>
              <TableCell className="text-haku-secondary">{kindLabel[item.kind]}</TableCell>
              <TableCell className="text-haku-secondary">{resourceCount(catalog.data)}</TableCell>
              <TableCell className="hidden text-haku-secondary lg:table-cell">{controlLabel(item, catalog.data)}</TableCell>
              <TableCell className="pe-6 lg:pe-10"><ConnectionStatus status={item.status} /></TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
        <ul aria-label="Integrations" className="px-4 md:hidden">
          {visible.map(({ item, catalog }) => <li key={item.id} className="border-b border-haku-divider-subtle">
            <Button variant="ghost" className="h-auto min-h-16 w-full justify-between whitespace-normal px-0 text-start font-normal"
              aria-label={`View ${item.name}`} aria-haspopup="dialog"
              onClick={event => { trigger.current = event.currentTarget; openDetails.current = false; setPeekId(item.id); setPeekOpen(true) }}>
              <span className="min-w-0">
                <span className="block wrap-anywhere">{item.name}</span>
                <span className="block text-xs text-haku-secondary">{kindLabel[item.kind]}{catalog.data ? ` · ${resourceCount(catalog.data)}` : ""}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <ConnectionStatus status={item.status} /><StudioIcon icon={ArrowRight01Icon} />
              </span>
            </Button>
          </li>)}
        </ul>
      </>}
    {peek && <IntegrationSheet key={peek.item.id} integration={peek.item} resources={peek.catalog.data}
      shared={shares.error ? "Unavailable" : shares.pending ? "Loading…" : [...(shares.byIntegration.get(peek.item.id) ?? [])].join(", ") || "No Spaces"}
      open={peekOpen} onOpenChange={setPeekOpen} afterClose={() => {
        setPeekId(null)
        if (openDetails.current) navigate(detailPath(peek.item.id))
      }}
      finalFocus={() => openDetails.current ? false : trigger.current}
      onDetails={() => { openDetails.current = true; setPeekOpen(false) }} />}
  </LiveShell>
}

function IntegrationSheet({ integration, resources, shared, open, onOpenChange, afterClose, finalFocus, onDetails }: {
  integration: Integration
  resources: IntegrationResource[] | undefined
  shared: string
  open: boolean
  onOpenChange: (open: boolean) => void
  afterClose: () => void
  finalFocus: () => HTMLButtonElement | false | null
  onDetails: () => void
}) {
  const reconnect = useReconnectIntegration(integration.id)
  return <ResponsiveOverlay phone open={open} onOpenChange={onOpenChange}
    onOpenChangeComplete={next => { if (!next) afterClose() }} finalFocus={finalFocus}
    title={integration.name} description={kindLabel[integration.kind]}
    footer={<>
      {integration.enabled && <Button variant="jade" loading={reconnect.isPending} onClick={() => reconnect.mutate()}>
        <StudioIcon icon={ReloadIcon} />Reconnect
      </Button>}
      <Button variant={integration.enabled ? "outline" : "jade"} onClick={onDetails}>
        Open details<StudioIcon icon={ArrowRight02Icon} />
      </Button>
    </>}>
    <dl>
      <DetailRow label="Status"><ConnectionStatus status={integration.status} /></DetailRow>
      <DetailRow label="Resources">{resourceCount(resources)}</DetailRow>
      <DetailRow label="Shared with">{shared}</DetailRow>
      <DetailRow label="Last contact">{lastContact(integration.lastGoodAt)}</DetailRow>
    </dl>
    {reconnect.isError && <Alert variant="error" className="mt-3">{problemMessage(reconnect.error)}</Alert>}
    {reconnect.isSuccess && <p className="mt-3 text-sm text-haku-secondary" role="status">Reconnect requested.</p>}
  </ResponsiveOverlay>
}
