import {
  Add01Icon,
  AlertCircleIcon,
  Delete02Icon,
  InformationCircleIcon,
  PuzzleIcon as PackageIcon,
  ReloadIcon,
  Search01Icon as SearchIcon,
} from "@hugeicons/core-free-icons"
import { useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import {
  contentsLabel, extensionKeys, extensionPath, useAddSource, useCatalog, useExtensionImpact, useInstalledExtensions, useRemoveSource, useSources,
  type CatalogItem, type CuratedStatus, type InstalledExtension,
} from "./data"
import { GitHubAccount } from "./github-account"
import { ExtensionActions, UpdateStatus } from "./lifecycle"

type Origin = "all" | "curated" | "custom"
const tabs = ["browse", "installed", "sources"] as const
type Tab = typeof tabs[number]

/** Extensions (Haku Flows K1–K6, K29, Z6): browse the catalog and added repositories, see what is installed. Owner-only. */
export default function Extensions() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = tabs.find(item => item === params.get("tab")) ?? "browse"
  const catalog = useCatalog()
  const installed = useInstalledExtensions()
  const sources = useSources()
  const [adding, setAdding] = useState(false)
  const addTrigger = useRef<HTMLButtonElement>(null)

  function addButton(variant: "outline" | "jade" = "outline") {
    return <Button variant={variant} onClick={event => { addTrigger.current = event.currentTarget; setAdding(true) }}>
      <StudioIcon icon={Add01Icon} />Add repository
    </Button>
  }

  return <LiveShell section="extensions" title="Extensions">
    <PageHeader title="Extensions" description={<p>Widgets and integrations from the Haku catalog and repositories you add. Install only what you trust.</p>} />
    <Tabs value={tab} onValueChange={value => setParams(value === "browse" ? {} : { tab: value }, { replace: true })} className="px-4 pb-10 sm:px-6 lg:px-10">
      <div className="border-b border-haku-divider-subtle">
        <TabsList variant="underline" aria-label="Extensions">
          <TabsTab value="browse">Browse</TabsTab>
          <TabsTab value="installed">Installed{installed.data && ` · ${installed.data.length}`}</TabsTab>
          <TabsTab value="sources">Sources{sources.data && ` · ${sources.data.length}`}</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="browse"><Browse catalog={catalog} installed={installed.data ?? []} addButton={addButton} /></TabsPanel>
      <TabsPanel value="installed"><Installed query={installed} /></TabsPanel>
      <TabsPanel value="sources"><Sources query={sources} addButton={addButton} /></TabsPanel>
    </Tabs>
    <AddRepository open={adding} onOpenChange={setAdding} finalFocus={() => addTrigger.current} />
  </LiveShell>
}

function curatedNotice(status: CuratedStatus) {
  if (status === "stale") return { title: "Showing the saved catalog", detail: "Haku couldn’t reach the catalog just now. Installed extensions keep working, and Haku tries again on its own." }
  if (status === "unavailable") return { title: "The Haku catalog is unreachable", detail: "Curated extensions will appear when GitHub answers. Installed extensions keep working, and repositories you added are still listed." }
  return null
}

function Browse({ catalog, installed, addButton }: {
  catalog: ReturnType<typeof useCatalog>
  installed: InstalledExtension[]
  addButton: (variant?: "outline" | "jade") => React.ReactNode
}) {
  const [search, setSearch] = useState("")
  const [origin, setOrigin] = useState<Origin>("all")
  if (catalog.isPending) return <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading extensions…</p>
  if (catalog.isError) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="Couldn’t load extensions" description={problemMessage(catalog.error)}
      action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
  }
  const items = catalog.data.items
  const notice = curatedNotice(catalog.data.curatedStatus)
  const term = search.trim().toLowerCase()
  const counts = { all: items.length, curated: items.filter(item => item.curated).length, custom: items.filter(item => !item.curated).length }
  const visible = items.filter(item => (origin === "all" || item.curated === (origin === "curated"))
    && (!term || `${item.title} ${item.repository}`.toLowerCase().includes(term)))
  return <div className="grid gap-4 pt-6">
    {notice && <Alert variant="warning"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{notice.title}</AlertTitle><AlertDescription>{notice.detail}</AlertDescription>
    </Alert>}
    {items.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full md:w-80">
        <Input type="search" aria-label="Search extensions" placeholder="Search extensions" value={search}
          onChange={event => setSearch(event.currentTarget.value)} className="[&_input]:ps-8" />
        <StudioIcon icon={SearchIcon} className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-haku-secondary" aria-hidden />
      </div>
      <SegmentedControl role="group" aria-label="Source">
        {(["all", "curated", "custom"] as const).map(value => <SegmentedControlItem key={value} aria-pressed={origin === value}
          data-pressed={origin === value || undefined} className="text-haku-secondary hover:text-foreground" onClick={() => setOrigin(value)}>
          {value === "all" ? "All" : value === "curated" ? "Curated" : "Custom"} · {counts[value]}
        </SegmentedControlItem>)}
      </SegmentedControl>
      <div className="ms-auto">{addButton()}</div>
    </div>}
    {!items.length ? <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="No extensions to browse"
      description="Add a public GitHub repository that publishes Haku extensions, or set up a curated catalog on the server." action={addButton("jade")} />
      : !visible.length ? <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No extensions match"
        description="Check the spelling, or add the repository that publishes it." action={addButton()} />
      : <ul aria-label="Extensions" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {visible.map(item => <li key={item.repository}>
          <CatalogCard item={item} installed={installed.find(entry => entry.repository === item.repository)} />
        </li>)}
      </ul>}
  </div>
}

function CatalogCard({ item, installed }: { item: CatalogItem; installed?: InstalledExtension }) {
  return <Card className="relative h-full transition-colors hover:border-haku-divider">
    <CardHeader className="gap-2">
      <div className="flex items-start justify-between gap-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-lg border border-haku-divider bg-haku-raised text-haku-secondary">
          <StudioIcon icon={PackageIcon} className="size-5" />
        </span>
        <span className="flex flex-wrap justify-end gap-1.5">
          {installed && <StatusBadge tone="positive">Installed</StatusBadge>}
          <StatusBadge tone={item.curated ? "positive" : "neutral"}>{item.curated ? "Curated" : "Custom"}</StatusBadge>
        </span>
      </div>
      <CardTitle render={<h2 />} className="mt-2 text-base font-normal">
        <Link to={extensionPath(item.repository)} className="after:absolute after:inset-0 hover:underline">
          {installed?.manifest.title ?? item.title}
        </Link>
      </CardTitle>
      <CardDescription className="wrap-anywhere">
        {item.repository}{item.version ? ` · ${item.version}` : ""}
      </CardDescription>
      {installed && <p className="text-sm text-haku-secondary">
        {contentsLabel(installed.manifest.widgets.length, Boolean(installed.manifest.runtime))}
      </p>}
    </CardHeader>
  </Card>
}

function Installed({ query }: { query: ReturnType<typeof useInstalledExtensions> }) {
  const client = useQueryClient()
  const [notice, setNotice] = useState("")
  const [checking, setChecking] = useState(false)
  if (query.isPending) return <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading installed extensions…</p>
  if (query.isError) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="Couldn’t load installed extensions" description={problemMessage(query.error)}
      action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
  }
  if (!query.data.length) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="No extensions installed"
      description="Extensions add widgets and integrations. Browse the catalog to install one; nothing reaches a display until someone publishes it."
      action={<Button variant="jade" render={<Link to="/extensions" />}>Browse extensions</Button>} />
  }
  async function checkForUpdates() {
    setChecking(true)
    try {
      // The checks queue behind each other (useAvailableUpdate), so asking for all at once is safe.
      await Promise.all(query.data!.map(item => client.refetchQueries({ queryKey: extensionKeys.update(item.id) })))
    } finally { setChecking(false) }
  }
  return <div className="grid gap-4 pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-sm text-haku-secondary">{notice}</p>
      <Button variant="outline" loading={checking} onClick={() => void checkForUpdates()}><StudioIcon icon={ReloadIcon} />Check for updates</Button>
    </div>
    <Table aria-label="Installed extensions" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={`w-2/5 ${columnLabel}`}>Name</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Source</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Contents</TableHead>
          <TableHead scope="col" className={columnLabel}>Used by</TableHead>
          <TableHead scope="col" className={columnLabel}>Status</TableHead>
          <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClasses}>
        {query.data.map(item => <TableRow key={item.id}>
          <TableCell className="whitespace-normal">
            <Link className="block wrap-anywhere hover:underline" to={extensionPath(item.repository)}>{item.manifest.title}</Link>
            <span className="block text-xs text-haku-secondary wrap-anywhere">{item.repository} · {item.activeVersion}</span>
          </TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">{item.curated ? "Curated" : "Custom"}</TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">
            {contentsLabel(item.manifest.widgets.length, Boolean(item.manifest.runtime))}
          </TableCell>
          <TableCell className="text-haku-secondary"><UsedBy id={item.id} /></TableCell>
          <TableCell><UpdateStatus extension={item} /></TableCell>
          <TableCell className="w-12 text-end"><ExtensionActions extension={item} onDone={setNotice} /></TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
  </div>
}

function UsedBy({ id }: { id: string }) {
  const impact = useExtensionImpact(id)
  if (!impact.data) return <>—</>
  const count = impact.data.displayIds.length
  return <>{count ? `${count} published ${count === 1 ? "display" : "displays"}` : "Not used"}</>
}

function Sources({ query, addButton }: { query: ReturnType<typeof useSources>; addButton: (variant?: "outline" | "jade") => React.ReactNode }) {
  const remove = useRemoveSource()
  if (query.isPending) return <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading sources…</p>
  if (query.isError) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="Couldn’t load sources" description={problemMessage(query.error)}
      action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
  }
  return <div className="grid gap-4 pt-6">
    <GitHubAccount />
    <Alert variant="info"><StudioIcon icon={InformationCircleIcon} aria-hidden />
      <AlertTitle>Repositories you add aren’t reviewed by Haku</AlertTitle>
      <AlertDescription>Haku still checks every release’s files against its manifest before installing. Extension code runs in a sandbox on the server, limited to what its manifest declares.</AlertDescription>
    </Alert>
    {!query.data.length ? <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="No repositories added"
      description="Add a public GitHub repository to browse its releases alongside the catalog." action={addButton("jade")} />
      : <>
        <div className="flex justify-end">{addButton()}</div>
        <ul aria-label="Sources" className="border-t border-haku-divider-subtle">
          {query.data.map(source => <li key={source.id} className="flex min-h-14 items-center gap-3 border-b border-haku-divider-subtle">
            <Link to={extensionPath(source.repository)} className="min-w-0 flex-1 wrap-anywhere hover:underline">github.com/{source.repository}</Link>
            <StatusBadge>Custom</StatusBadge>
            <Button variant="ghost" size="icon" aria-label={`Remove ${source.repository}`} loading={remove.isPending && remove.variables === source.id}
              onClick={() => remove.mutate(source.id)}><StudioIcon icon={Delete02Icon} /></Button>
          </li>)}
        </ul>
        {remove.isError && <Alert variant="error" role="alert">{problemMessage(remove.error)}</Alert>}
      </>}
  </div>
}

function validRepositoryUrl(value: string) {
  try {
    const url = new URL(value.trim())
    return url.hostname === "github.com" && /^\/[^/]+\/[^/]+\/?$/.test(url.pathname)
  } catch {
    return false
  }
}

/** Add repository (K3, K4): nothing is added until the URL resolves to a public repository on GitHub. */
function AddRepository({ open, onOpenChange, finalFocus }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const add = useAddSource()
  const valid = validRepositoryUrl(url)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (!valid) return input.current?.focus()
    add.mutate(url.trim(), { onSuccess: () => onOpenChange(false) })
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!add.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { setUrl(""); setSubmitted(false); add.reset() } }}
    title="Add repository" description="Browse releases from a public GitHub repository that publishes Haku extensions."
    initialFocus={phone ? undefined : input} finalFocus={finalFocus}
    footer={<>
      <Button variant="ghost" disabled={add.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} loading={add.isPending}>Add repository</Button>
    </>}>
    <form id={formId} noValidate onSubmit={submit} className="grid gap-4">
      <Field invalid={(submitted && !valid) || add.isError}>
        <FieldLabel>Repository URL</FieldLabel>
        <Input ref={input} type="url" value={url} placeholder="https://github.com/owner/repo" spellCheck={false} autoCapitalize="off"
          maxLength={160} disabled={add.isPending} onChange={event => { setUrl(event.target.value); add.reset() }} />
        {submitted && !valid ? <FieldError match>Enter a GitHub repository URL, such as https://github.com/owner/repo.</FieldError>
          : add.isError ? <FieldError match>{problemMessage(add.error)}</FieldError>
          : <FieldDescription>Haku reads tagged releases from it. Only add repositories you trust.</FieldDescription>}
      </Field>
    </form>
  </ResponsiveOverlay>
}
