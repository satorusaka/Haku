import { RequestError } from "@haku/browser"
import type { V1JsonConnector, V1WidgetPackage } from "@haku/contracts"
import {
  Add01Icon,
  AlertCircleIcon,
  ArrowUpRight01Icon as ArrowUpRightIcon,
  CheckmarkCircle02Icon as CircleCheckIcon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { useQueries, useQuery } from "@tanstack/react-query"
import { useRef, useState, type FormEvent } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { LiveShell } from "@/features/live-shell"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import {
  contentsLabel, extensionPath, shortDigest, useExtensionDetail, useInstall, useInstalledExtensions, useReleasePreview,
  type ExtensionPreview, type InstalledExtension,
} from "./data"

/** What the page shows about one release, whether it comes from GitHub (a preview) or from this server (installed). */
type ReleaseView = {
  title: string
  version: string
  curated: boolean
  digest: string
  commit: string
  connector: V1JsonConnector | null
  widgets: V1WidgetPackage[] | undefined
  widgetCount: number
}

const capabilityLabel: Record<string, string> = { "sensor.number.v1": "numeric readings", "light.power.v1": "light power" }

function connectorSummary(connector: V1JsonConnector) {
  return `Read-only HTTP · polls every ${connector.pollSeconds} s · ${connector.capability}`
}

/** Widget packages of an installed extension, read from this server's widget catalog by key. */
function useInstalledWidgets(packageKey: string | undefined) {
  const list = useQuery({ queryKey: ["editor", "widgets"], queryFn: ({ signal }) => studioApi.widgets(signal), enabled: Boolean(packageKey) })
  const owned = (list.data ?? []).filter(widget => packageKey && widget.key.startsWith(packageKey + "."))
  const versions = useQueries({
    queries: owned.map(widget => ({
      queryKey: ["editor", "widgets", widget.id, widget.activeVersionId],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.widgetVersion(widget.id, widget.activeVersionId, signal),
      staleTime: Infinity,
    })),
  })
  if (!list.isSuccess || versions.some(version => !version.data)) return undefined
  return versions.map(version => version.data!.package)
}

function fromPreview(preview: ExtensionPreview): ReleaseView {
  return {
    title: preview.manifest.title, version: preview.version, curated: preview.curated, digest: preview.manifestDigest,
    commit: preview.commit, connector: preview.connector, widgets: preview.widgets.map(widget => widget.package),
    widgetCount: preview.widgets.length,
  }
}

/** Failed checks (K10) and incompatible releases (K11) are answers about the release, shown in place of its details. */
function releaseProblem(error: unknown) {
  const code = error instanceof RequestError ? error.problem.code : undefined
  if (code === "INCOMPATIBLE_EXTENSION") return { title: "This release isn’t compatible with this server", tone: "warning" as const }
  if (code === "EXTENSION_ARTIFACT_MISMATCH") return { title: "This release failed its checks", tone: "error" as const }
  if (code?.startsWith("INVALID_EXTENSION") || code === "EXTENSION_SOURCE_MISMATCH") return { title: "This release isn’t a valid extension", tone: "error" as const }
  return { title: "Couldn’t load this release", tone: "error" as const }
}

/** Extension detail (K7–K11): source, release checks, contents and live widget previews, and install. Owner-only. */
export default function ExtensionDetail() {
  const { owner = "", repo = "" } = useParams()
  const repository = `${owner}/${repo}`.toLowerCase()
  const [params, setParams] = useSearchParams()
  const version = params.get("version") ?? undefined
  // Set by the install dialog; the page outlives the dialog, which closes as the extension appears in the installed list.
  const [justInstalled, setJustInstalled] = useState(false)
  const installedList = useInstalledExtensions()
  const installed = installedList.data?.find(item => item.repository === repository)
  const detail = useExtensionDetail(installed?.id)
  const installedWidgets = useInstalledWidgets(installed?.packageKey)
  const wantsPreview = installedList.isSuccess && (!installed || (version !== undefined && version !== installed.activeVersion))
  const preview = useReleasePreview(repository, version, wantsPreview)
  const [tab, setTab] = useState("overview")
  const [installing, setInstalling] = useState(false)
  const installTrigger = useRef<HTMLButtonElement>(null)

  const installedView: ReleaseView | undefined = installed && detail.data ? {
    title: installed.manifest.title, version: installed.activeVersion, curated: installed.curated, digest: detail.data.release.manifestDigest,
    commit: detail.data.release.commit, connector: detail.data.release.connector, widgets: installedWidgets,
    widgetCount: installed.manifest.widgets.length,
  } : undefined
  // A release checked from Releases replaces the installed one only when its checks pass.
  const view = wantsPreview && preview.data ? fromPreview(preview.data) : installedView
  const loading = installedList.isPending || (wantsPreview ? preview.isPending : Boolean(installed) && detail.isPending)
  const failure = wantsPreview ? preview.error : installed ? detail.error : installedList.error
  const problem = failure ? releaseProblem(failure) : null
  const title = view?.title ?? installed?.manifest.title ?? repository

  return <LiveShell section="extensions" title={title} detail>
    <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
      {justInstalled && installed && <Alert variant="success" role="status" className="mb-6">
        <StudioIcon icon={CircleCheckIcon} aria-hidden />
        <AlertTitle>{installed.manifest.title} {installed.activeVersion} is installed.</AlertTitle>
        <AlertDescription>{installed.manifest.connector
          ? "Set up a connection, then share its resources so Editors can use the widgets."
          : "Its widgets are in the editor’s Add widgets picker."}</AlertDescription>
      </Alert>}
      <header className="mb-6 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="wrap-anywhere text-2xl leading-8 font-normal">{title}</h1>
          <p className="mt-1 text-sm text-haku-secondary sm:mt-2">
            {[installed && `Installed ${installed.activeVersion}`, view ? (view.curated ? "Curated" : "Custom") : null, repository,
              !installed && view ? view.version : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
          <Button variant="outline" render={<a href={`https://github.com/${repository}`} target="_blank" rel="noreferrer" />}>
            View on GitHub<StudioIcon icon={ArrowUpRightIcon} />
          </Button>
          {installed ? installed.manifest.connector && <Button variant="jade" render={<Link to={`/integrations/new?extension=${installed.id}`} />}>
            <StudioIcon icon={Add01Icon} />Set up connection
          </Button>
            : <Button ref={installTrigger} variant="jade" disabled={!preview.data} onClick={() => setInstalling(true)}>
              <StudioIcon icon={Add01Icon} />{preview.data ? `Install ${preview.data.version}` : "Install"}
            </Button>}
        </div>
      </header>
      {problem && <Alert variant={problem.tone} role="alert" className="mb-6">
        <StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>{problem.title}</AlertTitle>
        <AlertDescription>
          {problemMessage(failure)}
          {version && <> <Link className="underline underline-offset-2" to={extensionPath(repository)}>View the recommended release</Link></>}
        </AlertDescription>
      </Alert>}
      <Tabs value={tab} onValueChange={value => setTab(String(value))}>
        <div className="border-b border-haku-divider-subtle">
          <TabsList variant="underline" aria-label="Extension details">
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="contents">Contents{view && ` · ${view.widgetCount + (view.connector ? 1 : 0)}`}</TabsTab>
            <TabsTab value="releases">Releases</TabsTab>
          </TabsList>
        </div>
        <TabsPanel value="overview">
          {loading ? <p role="status" className="flex items-center gap-2 py-6"><Spinner />Checking the release…</p>
            : view && <Overview view={view} repository={repository} />}
        </TabsPanel>
        <TabsPanel value="contents">{view && <Contents view={view} />}</TabsPanel>
        <TabsPanel value="releases">
          <Releases repository={repository} installed={installed} detail={detail.data} preview={wantsPreview ? preview : undefined}
            onInspect={next => setParams(next ? { version: next } : {}, { replace: true })} />
        </TabsPanel>
      </Tabs>
    </div>
    {preview.data && !installed && <InstallDialog preview={preview.data} open={installing} onOpenChange={setInstalling}
      onInstalled={() => { setJustInstalled(true); if (version) setParams({}, { replace: true }) }}
      finalFocus={() => installTrigger.current} />}
  </LiveShell>
}

function Overview({ view, repository }: { view: ReleaseView; repository: string }) {
  return <div className="mt-3 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
    <div className="grid gap-6">
      <DetailSection title="Contents">
        <dl>
          {view.connector && <DetailRow label="Integration" meta={connectorSummary(view.connector)}>{view.connector.mapping.label}</DetailRow>}
          {view.widgets?.map(widget => <DetailRow key={widget.key} label="Widget"
            meta={widget.footprints.map(size => `${size.cols}×${size.rows}`).join(", ")}>{widget.title}</DetailRow>)}
          {!view.widgets && view.widgetCount > 0 && <DetailRow label="Widgets">{view.widgetCount}</DetailRow>}
        </dl>
      </DetailSection>
      <DetailSection title="Release">
        <dl>
          <DetailRow label="Version">{view.version}</DetailRow>
          <DetailRow label="Compatibility" meta="Needs Haku Server 1"><StatusBadge tone="positive">Compatible</StatusBadge></DetailRow>
          <DetailRow label="Source" meta={view.curated ? "Curated catalog" : "Repository you added"} mono>github.com/{repository}</DetailRow>
          <DetailRow label="Release digest" meta="Checked before install" mono>{shortDigest(view.digest)}</DetailRow>
        </dl>
      </DetailSection>
    </div>
    <div className="grid gap-6">
      <DetailSection title="What it can do">
        <dl>
          <DetailRow label="Reads">{view.connector
            ? `A service you connect, over HTTP · ${capabilityLabel[view.connector.capability] ?? view.connector.capability}`
            : "Only resources you share with a Space"}</DetailRow>
          <DetailRow label="Writes">Nothing · read-only</DetailRow>
          <DetailRow label="Runs code">No · Haku runs it declaratively</DetailRow>
        </dl>
      </DetailSection>
      {view.widgetCount > 0 && <DetailSection title="Widgets">
        <div className="p-4">
          {view.widgets ? <WidgetPreviews widgets={view.widgets} /> : <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading previews…</p>}
          <p className="mt-3 text-sm text-haku-secondary">Previews use the display theme.</p>
        </div>
      </DetailSection>}
    </div>
  </div>
}

function WidgetPreviews({ widgets, labelled }: { widgets: V1WidgetPackage[]; labelled?: boolean }) {
  return <ul aria-label="Widget previews" className="flex flex-wrap items-start gap-4">
    {widgets.map(widget => <li key={widget.key} className="grid justify-items-start gap-2">
      <WidgetThumbnail entry={{ id: widget.key, key: widget.key, title: widget.title, manifest: widget }} scale={0.6} />
      {labelled && <span className="text-sm">{widget.title}</span>}
    </li>)}
  </ul>
}

function Contents({ view }: { view: ReleaseView }) {
  return <div className="mt-3 grid gap-6">
    {view.connector && <DetailSection title="Integration">
      <dl>
        <DetailRow label="Name">{view.connector.mapping.label}</DetailRow>
        <DetailRow label="Reads">{view.connector.mapping.type === "single" ? "One value" : "A list of values"} from a JSON endpoint</DetailRow>
        <DetailRow label="Polling">Every {view.connector.pollSeconds} seconds</DetailRow>
        <DetailRow label="Provides" mono>{view.connector.capability}</DetailRow>
        {view.connector.mapping.unit && <DetailRow label="Unit">{view.connector.mapping.unit}</DetailRow>}
      </dl>
    </DetailSection>}
    {view.widgets && view.widgets.length > 0 && <DetailSection title="Widgets">
      <div className="p-4"><WidgetPreviews widgets={view.widgets} labelled /></div>
      <dl>
        {view.widgets.map(widget => <DetailRow key={widget.key} label={widget.title} mono
          meta={Object.values(widget.inputs).join(", ") || "No inputs"}>
          {widget.footprints.map(size => `${size.cols}×${size.rows}`).join(" · ")}
        </DetailRow>)}
      </dl>
    </DetailSection>}
  </div>
}

function Releases({ repository, installed, detail, preview, onInspect }: {
  repository: string
  installed?: InstalledExtension
  detail?: ReturnType<typeof useExtensionDetail>["data"]
  preview?: ReturnType<typeof useReleasePreview>
  onInspect: (version: string | null) => void
}) {
  const [version, setVersion] = useState("")
  const rows = [
    ...(detail ? [{ version: detail.release.version, digest: detail.release.manifestDigest, commit: detail.release.commit, status: <StatusBadge tone="positive">Active</StatusBadge> }] : []),
    ...(detail?.rollback ? [{ version: detail.rollback.version, digest: detail.rollback.manifestDigest, commit: detail.rollback.commit, status: <StatusBadge>Rollback</StatusBadge> }] : []),
    ...(preview?.data ? [{ version: preview.data.version, digest: preview.data.manifestDigest, commit: preview.data.commit, status: <StatusBadge tone="info">Checked</StatusBadge> }] : []),
  ]
  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = version.trim().replace(/^v/, "")
    if (next) onInspect(next)
  }
  return <div className="grid gap-4 pt-3">
    {rows.length > 0 && <Table aria-label="Releases" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={columnLabel}>Version</TableHead>
          <TableHead scope="col" className={columnLabel}>Digest</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Commit</TableHead>
          <TableHead scope="col" className={columnLabel}>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClasses}>
        {rows.map(row => <TableRow key={row.version}>
          <TableCell>{row.version}</TableCell>
          <TableCell className="font-mono text-xs" title={`sha256:${row.digest}`}>{shortDigest(row.digest)}</TableCell>
          <TableCell className="hidden font-mono text-xs text-haku-secondary md:table-cell">{row.commit.slice(0, 7)}</TableCell>
          <TableCell>{row.status}</TableCell>
        </TableRow>)}
      </TableBody>
    </Table>}
    <form onSubmit={inspect} className="flex flex-wrap items-end gap-2" aria-label="Check another release">
      <label className="grid gap-1.5 text-sm">
        <span className="text-haku-secondary">Check a tagged release of {repository}</span>
        <Input value={version} onChange={event => setVersion(event.target.value)} placeholder="1.0.0" className="w-40" spellCheck={false} />
      </label>
      <Button variant="outline" type="submit">Check release</Button>
    </form>
    {installed && <p className="text-sm text-haku-secondary">Updating and rolling back {installed.manifest.title} arrive in a later release of Studio.</p>}
  </div>
}

/** Install preview (K8): restates what changes; nothing reaches a display until someone publishes. */
function InstallDialog({ preview, open, onOpenChange, onInstalled, finalFocus }: {
  preview: ExtensionPreview
  open: boolean
  onOpenChange: (open: boolean) => void
  onInstalled: () => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const install = useInstall()
  const widgets = preview.widgets.map(widget => widget.title).join(", ")
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!install.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) install.reset() }} finalFocus={finalFocus}
    title={`Install ${preview.manifest.title} ${preview.version}?`}
    description="Haku checked this release. Installing adds its contents to this server; nothing changes on displays until someone publishes them."
    footer={<>
      <Button variant="ghost" disabled={install.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      {/* mutateAsync resolves even if the dialog unmounts first, so the page always learns of the install. */}
      <Button variant="jade" loading={install.isPending} onClick={() => void install.mutateAsync(preview).then(() => {
        onInstalled()
        onOpenChange(false)
      }, () => {})}>Install</Button>
    </>}>
    <dl className="-mx-4">
      <DetailRow label="Adds" meta={widgets || undefined}>{contentsLabel(preview.widgets.length, preview.hasConnector)}</DetailRow>
      <DetailRow label="Source" meta={preview.curated ? "Curated" : "Custom"} mono>{preview.repository}</DetailRow>
      <DetailRow label="Digest" meta="Matches the release manifest" mono>{shortDigest(preview.manifestDigest)}</DetailRow>
      <DetailRow label="Access" meta="No code runs on the server">Read-only</DetailRow>
    </dl>
    {preview.hasConnector && <Alert variant="info" className="mt-4">
      <StudioIcon icon={InformationCircleIcon} aria-hidden />
      <AlertTitle>Next, set up a connection.</AlertTitle>
      <AlertDescription>The widgets show data once a connection is added and its resources are shared with a Space.</AlertDescription>
    </Alert>}
    {install.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(install.error)}</AlertTitle>
    </Alert>}
  </ResponsiveOverlay>
}
