import {
  Add01Icon,
  PuzzleIcon as PackageIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { useId, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LiveShell } from "@/features/live-shell"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import { contentsLabel, extensionPath, useAddSource, useCatalog, useExtensionImpact, useInstalledExtensions, useSources } from "./data"
import { ExtensionMemory } from "./connections"
import { Discover } from "./discover"
import { ExtensionIcon } from "./extension-icon"
import { ExtensionActions, UpdateNowButton, useDisplayNames } from "./lifecycle"
import { Sources } from "./sources"
import { UpdateStatus, UpdatesPage } from "./updates"

export type ExtensionsPage = "discover" | "installed" | "updates" | "sources"
const pages: Record<ExtensionsPage, { title: string }> = {
  discover: { title: "Discover" },
  installed: { title: "Installed" },
  updates: { title: "Updates" },
  sources: { title: "Sources" },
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
  const { title } = pages[page]
  return <LiveShell section="extensions" page={page} title={title} detail parent={{ label: "Extensions", to: "/extensions" }}>
    {page === "updates" ? <UpdatesPage query={installed} />
      : page === "installed" ? <><PageHeader title={title} /><div className="pb-10"><Installed query={installed} /></div></>
      : page === "sources" ? <Sources catalog={catalog} query={sources} installed={installed.data} addButton={addButton} />
      : <Discover catalog={catalog} installed={installed.data} addButton={addButton} />}
    <AddRepository open={adding} onOpenChange={setAdding} finalFocus={() => addTrigger.current} />
  </LiveShell>
}

export const InstalledExtensions = () => <Extensions page="installed" />
export const ExtensionUpdatesPage = () => <Extensions page="updates" />
export const ExtensionSources = () => <Extensions page="sources" />

function Installed({ query }: { query: ReturnType<typeof useInstalledExtensions> }) {
  const [notice, setNotice] = useState("")
  if (query.isPending) return <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading installed extensions…</p>
  if (query.isError) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="Couldn’t load installed extensions" description={problemMessage(query.error)}
      action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
  }
  if (!query.data.length) {
    return <EmptyState icon={<StudioIcon icon={PackageIcon} />} title="No extensions installed"
      description="Extensions add widgets and integrations."
      action={<Button variant="jade" render={<Link to="/extensions" />}>Browse extensions</Button>} />
  }
  return <div className="grid gap-4">
    {notice && <p role="status" className="px-4 text-sm text-haku-secondary sm:px-6 lg:px-10">{notice}</p>}
    <Table aria-label="Installed extensions" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={`sm:w-[34%] ps-4 sm:ps-6 lg:ps-10 ${columnLabel}`}>Name</TableHead>
          <TableHead scope="col" className={`hidden sm:table-cell ${columnLabel}`}>Version</TableHead>
          <TableHead scope="col" className={`hidden lg:table-cell ${columnLabel}`}>Contents</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Used by</TableHead>
          <TableHead scope="col" className={`hidden xl:table-cell ${columnLabel}`}>Memory</TableHead>
          <TableHead scope="col" className="pe-4 sm:pe-6 lg:pe-10"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={`${tableBodyClasses} [&_td]:h-[4.5rem]!`}>
        {query.data.map(item => <TableRow key={item.id} className="hover:bg-haku-raised">
          <TableCell className="w-full whitespace-normal ps-4 sm:w-auto sm:ps-6 lg:ps-10">
            <div className="flex items-center gap-3">
              <ExtensionIcon size={40} manifest={item.manifest} />
              <div className="min-w-0">
                <Link className="block wrap-anywhere hover:underline" to={extensionPath(item.repository)}>{item.manifest.title}</Link>
                <UpdateStatus extension={item} />
              </div>
            </div>
          </TableCell>
          <TableCell className="hidden font-mono text-xs tabular-nums sm:table-cell">{item.activeVersion}</TableCell>
          <TableCell className="hidden text-haku-secondary lg:table-cell">
            {contentsLabel(item.manifest.widgets.length, Boolean(item.manifest.runtime))}
          </TableCell>
          <TableCell className="hidden max-w-56 truncate text-haku-secondary md:table-cell"><UsedBy id={item.id} /></TableCell>
          <TableCell className="hidden font-mono text-xs text-haku-secondary tabular-nums xl:table-cell"><ExtensionMemory extensionId={item.id} /></TableCell>
          <TableCell className="pe-4 sm:pe-6 lg:pe-10">
            <div className="flex justify-end gap-2">
              {item.update.candidate && item.update.candidate.waiting !== "releaseRemoved" && <span className="max-sm:hidden"><UpdateNowButton short extension={item} onDone={setNotice} /></span>}
              <ExtensionActions extension={item} variant="outline" onDone={setNotice} />
            </div>
          </TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
  </div>
}

function UsedBy({ id }: { id: string }) {
  const impact = useExtensionImpact(id)
  const names = useDisplayNames(impact.data?.displayIds)
  return <>{!impact.data ? "—" : names.join(", ") || "Not used"}</>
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
    title="Add repository"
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
          : <FieldDescription>Only add repositories you trust.</FieldDescription>}
      </Field>
    </form>
  </ResponsiveOverlay>
}
