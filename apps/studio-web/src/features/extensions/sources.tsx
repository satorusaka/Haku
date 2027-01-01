import { Delete02Icon, GithubIcon, PuzzleIcon, ReloadIcon, UserGroupIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { DottedGap } from "@/components/haku/dotted"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"
import { extensionPath, useRemoveSource, type CatalogItem, type InstalledExtension, type useCatalog, type useSources } from "./data"
import { CommunitySwitch, WhenSeen } from "./community"
import { useEntries, type Entry } from "./discover"
import { ExtensionIcon } from "./extension-icon"
import { GitHubAccount } from "./github-account"
import { Developer } from "./test-build"
import { inset, Status } from "./updates"
import { SourceBlocksSkeleton } from "@/features/skeletons/extensions"

const catalogStates = {
  ready: <Status tone="positive">Reachable</Status>,
  stale: <Status tone="warning">Unreachable, showing the saved catalog</Status>,
  unavailable: <Status tone="warning">Unreachable</Status>,
}
const none: CatalogItem[] = []

/** Extensions › Sources (HAK-594): the official and community catalogs and the Owner's repositories, each with its extensions on a line below. */
export function Sources({ catalog, query, installed, addButton }: {
  catalog: ReturnType<typeof useCatalog>
  query: ReturnType<typeof useSources>
  installed: InstalledExtension[] | undefined
  addButton: (variant?: "outline" | "jade") => ReactNode
}) {
  const remove = useRemoveSource()
  const entries = useEntries(catalog.data?.items ?? none, installed)
  const status = catalog.data?.officialStatus
  const community = catalog.data?.community
  const row = (repository: string) => entries.find(item => item.repository === repository) ?? { repository, origin: "own", listedIn: null, title: repository, version: null }
  return <>
    <PageHeader title="Sources" />
    {query.isPending ? <SourceBlocksSkeleton />
      : query.isError ? <div className={inset}><EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="Couldn’t load sources" description={problemMessage(query.error)}
        action={<Button variant="outline" onClick={() => void query.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} /></div>
      : <div className="border-t border-haku-divider-subtle pb-10">
        {status && status !== "unconfigured" && <Source icon={<img src={mark} alt="" className="size-7" />} title="Official catalog" detail="Made by Haku" aside={catalogStates[status]}>
          {entries.filter(item => item.listedIn === "official").map(item => <SourceRow key={item.repository} entry={item} />)}
        </Source>}
        {community && community.status !== "unconfigured" && <Source icon={<StudioIcon icon={UserGroupIcon} size={22} />} title="Community catalog" detail="Made by other people, checked automatically"
          empty={community.enabled ? undefined : "Off"} aside={<>
            {community.status && community.status !== "ready" && catalogStates[community.status]}
            <CommunitySwitch enabled={community.enabled} />
          </>}>
          {community.enabled ? catalog.data!.items.flatMap(({ repository, listedIn }) => listedIn === "community" ? <SourceRow key={repository} entry={row(repository)} /> : []) : []}
        </Source>}
        <Source empty="No repositories added" icon={<StudioIcon icon={GithubIcon} size={22} />} title="Your repositories" detail="Not checked by Haku" aside={addButton()}>
          {query.data.map(({ id, repository }) => <SourceRow key={id} entry={row(repository)}>
            <Button variant="ghost" size="icon" className="-me-2" aria-label={`Remove ${repository}`} loading={remove.isPending && remove.variables === id}
              onClick={() => remove.mutate(id)}><StudioIcon icon={Delete02Icon} /></Button>
          </SourceRow>)}
        </Source>
        {remove.isError && <div className={cn("border-b border-haku-divider-subtle py-4", inset)}><Alert variant="error" role="alert">{problemMessage(remove.error)}</Alert></div>}
        <GitHubAccount settled={!catalog.isPending} />
        <Developer installed={installed ?? []} />
      </div>}
  </>
}

function Source({ icon, title, detail, aside, empty = "No extensions", children }: { empty?: string; icon: ReactNode; title: string; detail: string; aside: ReactNode; children: ReactNode[] }) {
  return <>
    <section aria-label={title}>
      <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-haku-raised py-5", inset)}>
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-background">{icon}</span>
        <div className="min-w-0 flex-1 basis-48"><h2 className="text-lg leading-6 font-medium">{title}</h2><p className="mt-0.5 text-sm text-haku-secondary">{detail}</p></div>
        {aside}
      </header>
      {children.length > 0 ? <ul className={cn("pt-1 pb-2", inset)}>{children}</ul>
        : <p className={cn("py-5 text-sm text-haku-secondary", inset)}>{empty}</p>}
    </section>
    <DottedGap />
  </>
}

function SourceRow({ entry, children }: { entry: Entry; children?: ReactNode }) {
  const { repository, title, version, manifest, installed, problem } = entry
  return <li className="group/source relative ps-15">
    {entry.read && <WhenSeen onSeen={() => entry.read!(repository)} />}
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
