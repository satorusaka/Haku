import { useQuery } from "@tanstack/react-query"
import { ArrowDown01Icon, ArrowUp01Icon, HistoryIcon, LayoutPanelTopIcon as PagesIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useState } from "react"
import { studioApi, type Configuration, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useDisplayConfiguration } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { lastSeenLabel } from "@/lib/display-profile"
import { StatusBadge } from "@/shell/status-badge"

export function DisplayPages({ display }: { display: Display }) {
  const current = useDisplayConfiguration(display)
  const [viewDraft, setViewDraft] = useState(false)
  const showDraft = viewDraft && Boolean(display.activeRevisionId)
  const draft = useQuery({
    queryKey: ["displays", display.id, "draft-pages"],
    queryFn: ({ signal }) => studioApi.draft(display.id, signal),
    enabled: showDraft,
  })
  const selected = showDraft ? draft : current
  return <section aria-label="Pages" className="grid gap-4 py-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-sm font-medium">{showDraft || !display.activeRevisionId ? "Draft pages" : "Published pages"}</h2>
      {display.activeRevisionId && <Button variant="outline" size="sm" onClick={() => setViewDraft(value => !value)}>
        {showDraft ? "Show published pages" : "Show draft pages"}
      </Button>}
    </div>
    {selected.isPending ? <p role="status" className="text-sm text-haku-secondary">Loading pages…</p> :
      selected.isError ? <Alert variant="error"><p>{problemMessage(selected.error)}</p>
        <Button variant="outline" onClick={() => void selected.refetch()}><StudioIcon icon={ReloadIcon} />Retry pages</Button></Alert> :
      <PageList configuration={selected.data.configuration} />}
  </section>
}

export function PublicationHistory({ display }: { display: Display }) {
  const [selected, setSelected] = useState<string | null>(null)
  const history = useQuery({ queryKey: ["displays", display.id, "publication-history"],
    queryFn: ({ signal }) => studioApi.revisions(display.id, signal) })
  const revision = useQuery({ queryKey: ["displays", display.id, "publication", selected],
    queryFn: ({ signal }) => studioApi.revision(display.id, selected!, signal), enabled: selected !== null })
  const entries = [...(history.data ?? [])].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
  if (history.isPending) return <p role="status" className="py-3 text-sm text-haku-secondary">Loading publication history…</p>
  if (history.isError) return <EmptyState icon={<StudioIcon icon={HistoryIcon} />} title="Couldn’t load publication history"
    description={problemMessage(history.error)} action={<Button variant="outline" onClick={() => void history.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
  if (!entries.length) return <EmptyState icon={<StudioIcon icon={HistoryIcon} />} title="No publications yet"
    description="Revisions appear here when this display is published." />

  return <section aria-label="Publication history" className="grid gap-4 py-3">
    <ul aria-label="Published revisions" className="divide-y border-y border-haku-divider-subtle">
      {entries.map(item => <li key={item.id} className="py-2">
        <div className="flex min-h-10 flex-wrap items-center gap-3 text-sm">
          <time className="flex-1" dateTime={item.publishedAt}>{lastSeenLabel(item.publishedAt)}</time>
          {item.id === display.activeRevisionId && <StatusBadge tone="positive">Active</StatusBadge>}
          <Button variant="outline" size="sm" aria-label={`${selected === item.id ? "Hide" : "View"} pages from revision ${item.id.slice(0, 8)}`}
            aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? null : item.id)}>
            {selected === item.id ? "Hide pages" : "View pages"}<StudioIcon icon={selected === item.id ? ArrowUp01Icon : ArrowDown01Icon} />
          </Button>
        </div>
        {selected === item.id && <div className="py-2">
          {revision.isPending ? <p role="status" className="text-sm text-haku-secondary">Loading revision pages…</p> :
            revision.isError ? <Alert variant="error"><p>{problemMessage(revision.error)}</p>
              <Button variant="outline" onClick={() => void revision.refetch()}><StudioIcon icon={ReloadIcon} />Retry revision</Button></Alert> :
            <PageList configuration={revision.data.configuration} />}
        </div>}
      </li>)}
    </ul>
  </section>
}

function PageList({ configuration }: { configuration: Configuration }) {
  const byId = new Map(configuration.pages.map(page => [page.id, page]))
  const order = new Set([...configuration.pageOrder, ...byId.keys()])
  const pages = [...order].flatMap(id => {
    const page = byId.get(id)
    return page ? [page] : []
  })
  if (!pages.length) return <EmptyState icon={<StudioIcon icon={PagesIcon} />} title="No pages" description="This version has no pages to inspect." />
  return <ul aria-label="Display pages" className="divide-y border-y border-haku-divider-subtle">
    {pages.map(page => <li key={page.id} className="flex min-h-14 flex-wrap items-center gap-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere font-medium">{page.name}</p>
        <p className="text-xs text-haku-secondary">
          {[page.layouts.landscape && "Landscape", page.layouts.portrait && "Portrait"].filter(Boolean).join(" · ") || "No layouts"}
        </p>
      </div>
      {page.id === configuration.homePageId && <StatusBadge tone="neutral">Home</StatusBadge>}
      <p className="text-xs text-haku-secondary">{page.widgets.length} {page.widgets.length === 1 ? "widget" : "widgets"}</p>
    </li>)}
  </ul>
}
