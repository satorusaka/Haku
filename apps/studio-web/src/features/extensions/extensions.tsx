import {
  Add01Icon,
  AlertCircleIcon,
  Delete02Icon,
  PuzzleIcon as PackageIcon,
  ReloadIcon,
  Search01Icon as SearchIcon,
} from "@hugeicons/core-free-icons"
import { SearchField } from "@/components/haku/search-field"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { useId, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router"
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
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LiveShell } from "@/features/live-shell"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import {
  contentsLabel, extensionPath, useAddSource, useCatalog, useExtensionImpact, useInstalledExtensions, useRemoveSource, useSources,
  type CatalogItem, type CuratedStatus, type InstalledExtension,
} from "./data"
import { GitHubAccount } from "./github-account"
import { ExtensionActions } from "./lifecycle"
import { UpdateStatus, UpdatesPage } from "./updates"

type Origin = "all" | "curated" | "custom"
export type ExtensionsPage = "discover" | "installed" | "updates" | "sources"
const pages: Record<ExtensionsPage, { title: string; description?: string }> = {
  discover: { title: "Discover", description: "Widgets and integrations from the Haku catalog and repositories you add." },
  installed: { title: "Installed" },
  updates: { title: "Updates" },
  sources: { title: "Sources", description: "Public GitHub repositories Haku reads extensions from." },
}

/**
 * Extensions (Haku Flows K1–K6, K29, Z6): one page per sidebar item under Extensions: discover the catalog and added
 * repositories, see what's installed, its updates, and the sources. Owner-only.
 */
export default function Extensions({ page = "discover" }: { page?: ExtensionsPage }) {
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
  const { title, description } = pages[page]
  return <LiveShell section="extensions" page={page} title={title} detail parent={{ label: "Extensions", to: "/extensions" }}>
    <PageHeader title={title} description={description && <p>{description}</p>}
      actions={(page === "discover" && catalog.data?.items.length) || (page === "sources" && sources.data?.length) ? addButton() : undefined} />
    {/* Installed is a full-width table, like Displays; the other pages keep the page margins. */}
    {page === "installed" ? <div className="pb-10"><Installed query={installed} /></div>
      : <div className="px-4 pb-10 sm:px-6 lg:px-10">
        {page === "discover" && <Browse catalog={catalog} installed={installed.data ?? []} addButton={addButton} />}
        {page === "updates" && <UpdatesPage query={installed} />}
        {page === "sources" && <Sources query={sources} addButton={addButton} />}
      </div>}
    <AddRepository open={adding} onOpenChange={setAdding} finalFocus={() => addTrigger.current} />
  </LiveShell>
}

export const InstalledExtensions = () => <Extensions page="installed" />
export const ExtensionUpdatesPage = () => <Extensions page="updates" />
export const ExtensionSources = () => <Extensions page="sources" />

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
  return <div className="grid gap-4">
    {notice && <Alert variant="warning"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{notice.title}</AlertTitle><AlertDescription>{notice.detail}</AlertDescription>
    </Alert>}
    {items.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <SearchField label="Search extensions" value={search} onSearch={setSearch} className="w-full md:w-80" />
      <ChoiceSegments aria-label="Source" value={origin} onChange={setOrigin} itemClassName="text-haku-secondary hover:text-foreground"
        options={(["all", "curated", "custom"] as const).map(value => ({ value, label: `${value === "all" ? "All" : value === "curated" ? "Curated" : "Custom"} · ${counts[value]}` }))} />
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
  const [notice, setNotice] = useState("")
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
  return <div className="grid gap-4">
    {notice && <p role="status" className="px-4 text-sm text-haku-secondary sm:px-6 lg:px-10">{notice}</p>}
    <Table aria-label="Installed extensions" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={`w-2/5 ps-4 sm:ps-6 lg:ps-10 ${columnLabel}`}>Name</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Source</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Contents</TableHead>
          <TableHead scope="col" className={`hidden sm:table-cell ${columnLabel}`}>Used by</TableHead>
          <TableHead scope="col" className={columnLabel}>Status</TableHead>
          <TableHead scope="col" className="pe-4 sm:pe-6 lg:pe-10"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClasses}>
        {query.data.map(item => <TableRow key={item.id}>
          <TableCell className="whitespace-normal ps-4 sm:ps-6 lg:ps-10">
            <Link className="block wrap-anywhere hover:underline" to={extensionPath(item.repository)}>{item.manifest.title}</Link>
            <span className="block text-xs text-haku-secondary wrap-anywhere">{item.repository} · {item.activeVersion}</span>
          </TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">{item.curated ? "Curated" : "Custom"}</TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">
            {contentsLabel(item.manifest.widgets.length, Boolean(item.manifest.runtime))}
          </TableCell>
          <TableCell className="hidden text-haku-secondary sm:table-cell"><UsedBy id={item.id} /></TableCell>
          <TableCell><UpdateStatus extension={item} /></TableCell>
          <TableCell className="w-12 pe-4 text-end sm:pe-6 lg:pe-10"><ExtensionActions extension={item} onDone={setNotice} /></TableCell>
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
  return <div className="grid gap-6">
    {!query.data.length ? <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="No repositories added"
      description="Add a public GitHub repository to browse its releases alongside the catalog." action={addButton("jade")} />
      : <>
        <section aria-labelledby="sources-repositories" className="grid gap-2">
          <h2 id="sources-repositories" className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Repositories · {query.data.length}</h2>
          <ul className="rounded-xl border border-haku-divider-subtle bg-card px-3.5">
          {query.data.map(source => <li key={source.id} className="flex min-h-14 items-center gap-3 border-b border-haku-divider-subtle last:border-b-0">
            <Link to={extensionPath(source.repository)} className="min-w-0 flex-1 wrap-anywhere hover:underline">github.com/{source.repository}</Link>
            <StatusBadge>Custom</StatusBadge>
            <Button variant="ghost" size="icon" aria-label={`Remove ${source.repository}`} loading={remove.isPending && remove.variables === source.id}
              onClick={() => remove.mutate(source.id)}><StudioIcon icon={Delete02Icon} /></Button>
          </li>)}
          </ul>
          <p className="text-xs text-haku-secondary">Haku doesn’t review these. Add only ones you trust.</p>
        </section>
        {remove.isError && <Alert variant="error" role="alert">{problemMessage(remove.error)}</Alert>}
      </>}
    <GitHubAccount />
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
