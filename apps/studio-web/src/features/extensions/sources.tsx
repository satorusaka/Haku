import { Delete02Icon, GithubIcon, PuzzleIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"
import { extensionPath, useRemoveSource, type CatalogItem, type InstalledExtension, type useCatalog, type useSources } from "./data"
import { useEntries } from "./discover"
import { ExtensionIcon } from "./extension-icon"
import { GitHubAccount } from "./github-account"
import { Developer } from "./test-build"
import { dotted, inset, Status } from "./updates"

const catalogStates = {
  ready: <Status tone="positive">Reachable</Status>,
  stale: <Status tone="warning">Unreachable, showing the saved catalog</Status>,
  unavailable: <Status tone="warning">Unreachable</Status>,
}
const none: CatalogItem[] = []

/** Extensions › Sources (HAK-594): the Haku catalog and the Owner's repositories, each with its extensions on a line below. */
export function Sources({ catalog, query, installed, addButton }: {
  catalog: ReturnType<typeof useCatalog>
  query: ReturnType<typeof useSources>
  installed: InstalledExtension[] | undefined
  addButton: (variant?: "outline" | "jade") => ReactNode
}) {
  const remove = useRemoveSource()
  const entries = useEntries(catalog.data?.items ?? none, installed)
  const status = catalog.data?.curatedStatus
  const row = (repository: string) => entries.find(item => item.repository === repository) ?? { repository, title: repository, version: null }
  return <>
    <PageHeader title="Sources" />
    {query.isPending ? <p role="status" className={cn("flex items-center gap-2 py-6", inset)}><Spinner />Loading sources…</p>
      : query.isError ? <div className={inset}><EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="Couldn’t load sources" description={problemMessage(query.error)}
        action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} /></div>
      : <div className="border-t border-haku-divider-subtle pb-10">
        {status && status !== "unconfigured" && <Source icon={<img src={mark} alt="" className="size-7" />} title="Haku catalog" detail="Reviewed by Haku" aside={catalogStates[status]}>
          {entries.filter(item => item.curated).map(item => <SourceRow key={item.repository} entry={item} />)}
        </Source>}
        <Source icon={<StudioIcon icon={GithubIcon} size={22} />} title="Your repositories" detail="Not reviewed by Haku" aside={addButton()}>
          {query.data.map(({ id, repository }) => <SourceRow key={id} entry={row(repository)}>
            <Button variant="ghost" size="icon" className="-me-2" aria-label={`Remove ${repository}`} loading={remove.isPending && remove.variables === id}
              onClick={() => remove.mutate(id)}><StudioIcon icon={Delete02Icon} /></Button>
          </SourceRow>)}
        </Source>
        {remove.isError && <div className={cn("border-b border-haku-divider-subtle py-4", inset)}><Alert variant="error" role="alert">{problemMessage(remove.error)}</Alert></div>}
        <GitHubAccount />
        <Developer installed={installed ?? []} />
      </div>}
  </>
}

function Source({ icon, title, detail, aside, children }: { icon: ReactNode; title: string; detail: string; aside: ReactNode; children: ReactNode[] }) {
  return <>
    <section aria-label={title}>
      <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-haku-raised py-5", inset)}>
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-background">{icon}</span>
        <div className="min-w-0 flex-1 basis-48"><h2 className="text-lg leading-6 font-medium">{title}</h2><p className="mt-0.5 text-sm text-haku-secondary">{detail}</p></div>
        {aside}
      </header>
      {children.length > 0 ? <ul className={cn("pt-1 pb-2", inset)}>{children}</ul>
        : <p className={cn("py-5 text-sm text-haku-secondary", inset)}>{title === "Your repositories" ? "No repositories added" : "No extensions"}</p>}
    </section>
    <div aria-hidden className={cn("h-6 border-y border-haku-divider-subtle", dotted)} />
  </>
}

function SourceRow({ entry, children }: { entry: Pick<ReturnType<typeof useEntries>[number], "repository" | "title" | "version" | "manifest" | "installed" | "problem">; children?: ReactNode }) {
  const { repository, title, version, manifest, installed, problem } = entry
  return <li className="group/source relative ps-15">
    <span aria-hidden className="absolute top-0 left-[21.5px] h-full w-px bg-haku-divider group-last/source:h-8" />
    <span className="absolute top-4 left-1.5 rounded-lg bg-background ring-4 ring-background"><ExtensionIcon size={32} manifest={manifest ?? { repository, version: "" }} /></span>
    <div className="flex min-h-16 items-center gap-3 border-b border-haku-divider-subtle py-2.5 group-last/source:border-b-0">
      <span className="min-w-0 flex-1">
        <Link to={extensionPath(repository)} className="block truncate text-sm hover:underline">{title}</Link>
        {title !== repository && <span className="block truncate text-xs text-haku-secondary">{repository}</span>}
        {problem && <span className="block text-xs text-haku-secondary">{problem}</span>}
      </span>
      {installed && <Status tone="positive">Installed</Status>}
      <span className="min-w-14 text-end font-mono text-xs text-haku-secondary tabular-nums max-sm:hidden">{version}</span>
      {children}
    </div>
  </li>
}
