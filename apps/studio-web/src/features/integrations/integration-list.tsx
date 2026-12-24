import { Add01Icon, ArrowDataTransferHorizontalIcon, FilterIcon, Plug01Icon as PlugIcon, ReloadIcon, Search01Icon as SearchIcon } from "@hugeicons/core-free-icons"
import { useQueries } from "@tanstack/react-query"
import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import type { Integration, IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { ActionMenu } from "@/components/haku/action-menu"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { Button } from "@/components/ui/button"
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { IconTile } from "@/features/extensions/extension-icon"
import { LiveShell } from "@/features/live-shell"
import { cn } from "@/lib/utils"
import { resourcesQuery, useIntegrationReplacement, useIntegrations, useProvider, useReconnectIntegration } from "./data"
import {
  byUrgency, columnLabel, ConnectionStatus, IntegrationToolbar, sinceContact, statusLabel, tableBodyClasses, tableClasses, tableHeadClasses, useKindLabel,
} from "./integration-state"
import { countKinds, kindSummary } from "./resource-kinds"

const addPath = "/integrations/new"
const detailPath = (id: string) => `/integrations/${id}`

/** Integrations › Connected: every connection in one table, the ones that need the Owner first. */
export default function IntegrationList() {
  const kindOf = useKindLabel()
  const integrations = useIntegrations()
  const [params, setParams] = useSearchParams()
  const [notice, setNotice] = useState("")
  const items = integrations.data ?? []
  const resources = useQueries({ queries: items.map(item => resourcesQuery(item.id)) })
  const search = params.get("q") ?? ""
  const status = params.get("status") ?? ""
  const activeStatus = Object.hasOwn(statusLabel, status) ? status : ""
  const visible = items.map((item, index) => ({ item, resources: resources[index]?.data }))
    .filter(({ item }) => (!activeStatus || activeStatus === item.status)
      && `${item.name} ${kindOf(item)}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => byUrgency(first.item, second.item))

  function setFilter(key: "q" | "status", value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function refresh() {
    void integrations.refetch()
    for (const catalog of resources) void catalog.refetch()
  }

  const add = <Button variant="jade" render={<Link to={addPath} />}><StudioIcon icon={Add01Icon} />Add integration</Button>

  return <LiveShell section="integrations" page="connected" title="Connected" detail>
    <PageHeader title="Connected" actions={items.length > 0 && add}>
      {(items.length > 0 || !integrations.isSuccess) && <IntegrationToolbar label="Search integrations" search={search} onSearch={value => setFilter("q", value)}
        refreshing={integrations.isFetching} onRefresh={refresh}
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
      {notice && <p role="status" className="mt-3 text-sm text-haku-secondary">{notice}</p>}
    </PageHeader>
    {integrations.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integrations…</p>
      : integrations.isError ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="Couldn’t load integrations" description={problemMessage(integrations.error)}
        action={<Button variant="outline" onClick={refresh}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
      : !items.length ? <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="No integrations yet"
        description="Add a connection to bring resources into Haku." action={add} />
      : !visible.length ? <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No integrations match your filters"
        action={<Button variant="outline" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} />
      : <div className="pb-10"><Table aria-label="Integrations" className={tableClasses}>
        <TableHeader className={tableHeadClasses}>
          <TableRow>
            <TableHead scope="col" className={cn("ps-4 sm:w-[27%] sm:ps-6 lg:ps-10", columnLabel)}>Name</TableHead>
            <TableHead scope="col" className={cn("hidden sm:table-cell", columnLabel)}>Status</TableHead>
            <TableHead scope="col" className={cn("hidden md:table-cell", columnLabel)}>Resources</TableHead>
            <TableHead scope="col" className={cn("hidden lg:table-cell", columnLabel)}>Used by</TableHead>
            <TableHead scope="col" className={cn("hidden xl:table-cell", columnLabel)}>Last contact</TableHead>
            <TableHead scope="col" className="pe-4 sm:pe-6 lg:pe-10"><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className={cn(tableBodyClasses, "[&_td]:h-[4.5rem]!")}>
          {visible.map(({ item, resources: own }) => <Row key={item.id} integration={item} resources={own} onNotice={setNotice} />)}
        </TableBody>
      </Table></div>}
  </LiveShell>
}

function Row({ integration, resources, onNotice }: {
  integration: Integration; resources: IntegrationResource[] | undefined; onNotice: (message: string) => void
}) {
  const kindOf = useKindLabel()
  const provider = useProvider(integration)
  const reconnect = useReconnectIntegration(integration.id)
  const kinds = resources && countKinds(resources)
  const count = kinds?.reduce((total, kind) => total + kind.count, 0)
  const status = <ConnectionStatus status={integration.status} apiKey={Boolean(provider?.apiKey)} />
  const { id, name } = integration
  const askAgain = () => reconnect.mutate(undefined, {
    onSuccess: () => onNotice(`Reconnecting ${name}.`), onError: error => onNotice(problemMessage(error)),
  })
  return <TableRow className="hover:bg-haku-raised">
    <TableCell className="w-full ps-4 whitespace-normal sm:w-auto sm:ps-6 lg:ps-10">
      <div className="flex items-center gap-3 py-2">
        <IconTile size={40} src={provider?.iconUrl ?? null} icon={provider?.icon} />
        <div className="min-w-0">
          <p className="wrap-anywhere"><Link className="hover:underline" to={detailPath(id)}>{name}</Link>
            {provider && !name.includes(provider.title) && <span className="text-haku-tertiary"> · {provider.title}</span>}</p>
          <p className="text-xs text-haku-secondary">{kindOf(integration)}</p>
          <span className="mt-1.5 block sm:hidden">{status}</span>
        </div>
      </div>
    </TableCell>
    <TableCell className="hidden sm:table-cell">{status}</TableCell>
    <TableCell className="hidden md:table-cell">
      <span className="font-mono text-xs tabular-nums">{count ?? "—"}</span>
      {kinds && kinds.length > 0 && <span className="block text-xs text-haku-secondary">{kindSummary(kinds)}</span>}
    </TableCell>
    <TableCell className="hidden max-w-56 truncate text-haku-secondary lg:table-cell"><UsedBy id={id} /></TableCell>
    <TableCell className="hidden text-haku-secondary tabular-nums xl:table-cell">{sinceContact(integration.lastGoodAt)}</TableCell>
    <TableCell className="pe-4 sm:pe-6 lg:pe-10">
      <div className="flex justify-end gap-2">
        {integration.status === "offline" && <Button variant="outline" className="max-sm:hidden" loading={reconnect.isPending} onClick={askAgain}
          aria-label={`Reconnect ${name}`}>Reconnect</Button>}
        {integration.status === "invalidCredentials" && <Button variant="outline" className="max-sm:hidden"
          render={<Link to={detailPath(id)} state={{ fix: true }} />}>{provider?.apiKey ? "Replace key" : "Fix sign-in"}</Button>}
        <ActionMenu label={`Actions for ${name}`}>
          {integration.enabled && <MenuItem closeOnClick disabled={reconnect.isPending} onClick={askAgain}><StudioIcon icon={ReloadIcon} aria-hidden />Reconnect</MenuItem>}
          <MenuItem render={<Link to={`${detailPath(id)}/replace`} />}><StudioIcon icon={ArrowDataTransferHorizontalIcon} aria-hidden />Replace with another…</MenuItem>
        </ActionMenu>
      </div>
    </TableCell>
  </TableRow>
}

function UsedBy({ id }: { id: string }) {
  const { data } = useIntegrationReplacement(id, null)
  if (!data) return "—"
  const names = data.displays.map(display => display.name)
  if (names.length) return names.join(", ")
  return data.photoDisplays ? `Photos on ${data.photoDisplays} ${data.photoDisplays === 1 ? "display" : "displays"}` : "Not used"
}
