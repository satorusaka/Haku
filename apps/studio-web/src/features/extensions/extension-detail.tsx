import { RequestError } from "@haku/browser"
import type { V1ExtensionManifest } from "@haku/contracts"
import type { V3Manifest, V3Registry } from "@haku/contracts/v3"
import { registryOf } from "@haku/browser/v3-runtime"
import {
  Add01Icon,
  AlertCircleIcon,
  ArrowUpRight01Icon as ArrowUpRightIcon,
  CheckmarkCircle02Icon as CircleCheckIcon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { problemMessage } from "@/api/errors"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { LiveShell } from "@/features/live-shell"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { useMediaQuery } from "@/shell/use-media-query"
import { StatusBadge } from "@/shell/status-badge"
import {
  contentsLabel, extensionPath, releaseWidgets, shortDigest, sizeLabel, useExtensionDetail, useInstall, useInstalledExtensions, useInstalledWidgets, useReleasePreview,
  useReleases, type ExtensionPreview, type ReleaseSummary,
} from "./data"
import { ExtensionActions } from "./lifecycle"
import { ExtensionUpdates } from "./updates"
import { ExtensionUsage } from "./usage"
import { accessRating, CodeNotice, RuntimePermissions } from "./runtime-permissions"

/** What the page shows about one release, whether it comes from GitHub (a preview) or from this server (installed). */
type ReleaseView = {
  title: string
  version: string
  curated: boolean
  digest: string
  commit: string
  /** Format 3 widgets, drawn from their own preview data like the Add widgets picker. */
  widgets: V3Manifest[] | undefined
  /** Titles of format 2 widgets in an older release: listed, not drawn. */
  older: string[]
  widgetCount: number
  manifest: V1ExtensionManifest
  /** A release that isn't installed draws its widgets against its own capabilities (HAK-362); else the installed ones. */
  registry?: V3Registry
}

function runtimeSummary(runtime: NonNullable<V1ExtensionManifest["runtime"]>) {
  return `Runs on your Haku server · ${runtime.live ? "stays connected" : `refreshes every ${runtime.refreshSeconds} s`}`
}

function fromPreview(preview: ExtensionPreview): ReleaseView {
  const { widgets, older } = releaseWidgets(preview.widgets.map(widget => widget.package))
  return {
    title: preview.manifest.title, version: preview.version, curated: preview.curated, digest: preview.manifestDigest,
    commit: preview.commit, widgets, older,
    widgetCount: preview.widgets.length,
    manifest: preview.manifest,
    registry: registryOf({ capabilities: preview.capabilities }),
  }
}

/** This server's major version, which a release's manifest must declare to run here. */
const serverMajor = 1

/**
 * Failed checks (K10) and incompatible releases (K11) are answers about the release, shown in place of its details.
 * K10 names the file whose digest didn't match; K11 names the server version it needs and the newest release that fits.
 */
function releaseProblem(error: unknown, version: string | undefined, release: ReleaseSummary | undefined) {
  const problem = error instanceof RequestError ? error.problem : undefined
  const code = problem?.code
  if (code === "INCOMPATIBLE_EXTENSION") {
    const needs = release?.serverMajor && release.serverMajor !== serverMajor ? release.serverMajor : undefined
    return {
      tone: "warning" as const, incompatible: true,
      title: needs && needs > serverMajor ? `${version ? `Version ${version}` : "This release"} needs a newer Haku.`
        : "This release isn’t compatible with this server.",
      description: needs ? `It needs Haku Server ${needs}; this server runs ${serverMajor}.` : problemMessage(error),
    }
  }
  if (code === "EXTENSION_ARTIFACT_MISMATCH") {
    const artifact = problem?.artifact
    return {
      tone: "error" as const, incompatible: false, title: "This release failed Haku’s checks, so nothing was installed.",
      description: artifact
        ? `${artifact.path} doesn’t match the digest in its manifest: expected ${shortDigest(artifact.expectedSha256)}, received ${shortDigest(artifact.receivedSha256)}. Try again later or contact the publisher.`
        : problemMessage(error),
      digests: artifact && `Expected sha256:${artifact.expectedSha256}\nReceived sha256:${artifact.receivedSha256}`,
    }
  }
  const invalid = code?.startsWith("INVALID_EXTENSION") || code === "EXTENSION_SOURCE_MISMATCH"
  // The first file issue names what the publisher needs to fix, such as an unbounded capability field.
  const issue = invalid ? problem?.issues?.[0] : undefined
  return { tone: "error" as const, incompatible: false, title: invalid ? "This release isn’t a valid extension." : "Couldn’t load this release.",
    description: issue ? `${problemMessage(error)} ${issue.path.slice(1)}: ${issue.message}` : problemMessage(error) }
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
  const [notice, setNotice] = useState("")
  // Set by "Install … instead" (K11): opens the install dialog once that release passes its checks.
  const [installAfterCheck, setInstallAfterCheck] = useState<string | null>(null)
  const installTrigger = useRef<HTMLButtonElement>(null)
  const releases = useReleases(repository)

  const installedView: ReleaseView | undefined = installed && detail.data ? {
    title: installed.manifest.title, version: installed.activeVersion, curated: installed.curated, digest: detail.data.release.manifestDigest,
    commit: detail.data.release.commit, widgets: installedWidgets, older: [],
    widgetCount: installed.manifest.widgets.length,
    manifest: installed.manifest,
  } : undefined
  // A release checked from Releases replaces the installed one only when its checks pass.
  const view = wantsPreview && preview.data ? fromPreview(preview.data) : installedView
  const loading = installedList.isPending || (wantsPreview ? preview.isPending : Boolean(installed) && detail.isPending)
  const failure = wantsPreview ? preview.error : installed ? detail.error : installedList.error
  const problem = failure ? releaseProblem(failure, version, releases.data?.items.find(item => item.version === version)) : null
  const title = view?.title ?? installed?.manifest.title ?? repository
  // The newest release that works here, offered when the one asked for doesn't (K11).
  const fallback = problem?.incompatible && releases.data?.latestCompatible !== version ? releases.data?.latestCompatible ?? null : null
  useEffect(() => {
    if (installAfterCheck && preview.data?.version === installAfterCheck && !installed) {
      setInstallAfterCheck(null)
      setInstalling(true)
    }
  }, [installAfterCheck, preview.data, installed])

  return <LiveShell section="extensions" page={installed ? "installed" : "discover"} title={title} detail
    parent={installed ? { label: "Installed", to: "/extensions/installed" } : { label: "Discover", to: "/extensions" }}>
    <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
      {justInstalled && installed && <Alert variant="success" role="status" className="mb-6">
        <StudioIcon icon={CircleCheckIcon} aria-hidden />
        <AlertTitle>{installed.manifest.title} {installed.activeVersion} is installed.</AlertTitle>
        <AlertDescription>{installed.manifest.runtime
          ? "Set up a connection so Editors can use the widgets with its resources."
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
          {installed ? <>
            {installed.manifest.runtime && <Button variant="jade" render={<Link to={`/integrations/new?extension=${installed.id}`} />}>
              <StudioIcon icon={Add01Icon} />Set up connection
            </Button>}
            <ExtensionActions extension={installed} onDone={message => {
              setNotice(message)
              // After removal the page shows the catalog release again.
              if (message.endsWith("was removed.")) setParams({}, { replace: true })
            }} />
          </>
            : <>
              {fallback && <Button variant="outline" onClick={() => { setInstallAfterCheck(fallback); setParams({ version: fallback }, { replace: true }) }}>
                Install {fallback} instead
              </Button>}
              <Button ref={installTrigger} variant="jade" disabled={!preview.data} onClick={() => setInstalling(true)}>
                <StudioIcon icon={Add01Icon} />{preview.data ? `Install ${preview.data.version}` : version ? `Install ${version}` : "Install"}
              </Button>
            </>}
        </div>
      </header>
      {notice && <p role="status" className="mb-4 text-sm text-haku-secondary">{notice}</p>}
      {problem && <Alert variant={problem.tone} role="alert" className="mb-6">
        <StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>{problem.title}</AlertTitle>
        <AlertDescription className="wrap-anywhere">
          <p>
            <span title={problem.digests || undefined}>{problem.description}</span>
            {fallback && <> {fallback} is the newest release that works on this server.</>}
            {installed && fallback ? <> <Link className="underline underline-offset-2" to={extensionPath(repository, fallback)}>View {fallback}</Link></>
              : version && <> <Link className="underline underline-offset-2" to={extensionPath(repository)}>View the recommended release</Link></>}
          </p>
        </AlertDescription>
      </Alert>}
      <Tabs value={tab} onValueChange={value => setTab(String(value))}>
        <div className="border-b border-haku-divider-subtle">
          <TabsList variant="underline" aria-label="Extension details">
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="contents">Contents{view && ` · ${view.widgetCount + (view.manifest.runtime ? 1 : 0)}`}</TabsTab>
            <TabsTab value="releases">Releases{releases.data && ` · ${releases.data.items.length}`}</TabsTab>
          </TabsList>
        </div>
        <TabsPanel value="overview">
          {loading ? <p role="status" className="flex items-center gap-2 py-6"><Spinner />Checking the release…</p>
            : view && <Overview view={view} repository={repository}
              updates={installed && !wantsPreview ? <>
                <ExtensionUpdates extension={installed} onDone={setNotice} />
                {installed.manifest.runtime && <ExtensionUsage extensionId={installed.id} />}
              </> : null} />}
        </TabsPanel>
        <TabsPanel value="contents">{view && <Contents view={view} />}</TabsPanel>
        <TabsPanel value="releases">
          <Releases repository={repository} releases={releases} detail={detail.data} inspected={wantsPreview ? version : undefined}
            onInspect={next => setParams(next && next !== installed?.activeVersion ? { version: next } : {}, { replace: true })} />
        </TabsPanel>
      </Tabs>
    </div>
    {preview.data && !installed && <InstallDialog preview={preview.data} open={installing} onOpenChange={setInstalling}
      onInstalled={() => { setJustInstalled(true); if (version) setParams({}, { replace: true }) }}
      finalFocus={() => installTrigger.current} />}
  </LiveShell>
}

function Overview({ view, repository, updates }: { view: ReleaseView; repository: string; updates?: React.ReactNode }) {
  return <div className="mt-3 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
    <div className="grid gap-6">
      <DetailSection title="Contents">
        <dl>
          {view.manifest.runtime && <DetailRow label="Integration" meta={runtimeSummary(view.manifest.runtime)}>{view.title}</DetailRow>}
          {view.widgets?.map(widget => <DetailRow key={widget.key} label="Widget"
            meta={footprintList(widget).join(", ")}>{widget.title}</DetailRow>)}
          {view.older.map(title => <DetailRow key={title} label="Widget" meta="Older widget format · not shown here">{title}</DetailRow>)}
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
      {updates}
      <DetailSection title="What it can do">
        <dl>
          {view.manifest.runtime ? <>
            {/* Plain text, not badges: it has to wrap in the narrow column. */}
            <DetailRow label="Runs code">{accessRating(view.manifest).join(" · ") || "In Haku’s sandbox"}</DetailRow>
            <DetailRow label="Reaches">{view.manifest.runtime.network.length || view.manifest.runtime.local.length ? <ul>
              {view.manifest.runtime.network.map(entry => <li key={entry.host}><Hostname host={entry.host} /></li>)}
              {view.manifest.runtime.local.length > 0 && <li>A device you enter</li>}
            </ul> : "Nothing outside Haku"}</DetailRow>
            <DetailRow label="Writes">{view.manifest.runtime.actions ? "Responds to its widgets’ controls" : "Nothing · read-only"}</DetailRow>
          </> : <>
            <DetailRow label="Reads">Only resources you share with a Space</DetailRow>
            <DetailRow label="Writes">Nothing · read-only</DetailRow>
            <DetailRow label="Runs code">No · Haku runs it declaratively</DetailRow>
          </>}
        </dl>
      </DetailSection>
      {view.widgetCount > 0 && <DetailSection title="Widgets">
        <div className="p-4">
          {view.widgets ? <WidgetPreviews widgets={view.widgets} registry={view.registry} /> : <p role="status" className="flex items-center gap-2 text-sm"><Spinner />Loading previews…</p>}
          <p className="mt-3 text-sm text-haku-secondary">Previews use the display theme.</p>
        </div>
      </DetailSection>}
    </div>
  </div>
}

/** A package's sizes, such as 2×2 or Full Page. */
function footprintList(widget: V3Manifest) {
  return [...new Set(widget.layouts.map(({ footprint }) => sizeLabel(footprint)))]
}

/** Each widget at its default size, drawn from its own preview data, the same as in Add widgets (HAK-332). */
function WidgetPreviews({ widgets, labelled, registry }: { widgets: V3Manifest[]; labelled?: boolean; registry?: V3Registry }) {
  return <WidgetRegistryContext.Provider value={registry}><ul aria-label="Widget previews" className="flex flex-wrap items-start gap-4">
    {widgets.map(widget => <li key={widget.key} className="grid justify-items-start gap-2">
      <WidgetThumbnail entry={{ id: widget.key, key: widget.key, title: widget.title, manifest: widget }} scale={0.6} />
      {labelled && <span className="text-sm">{widget.title}</span>}
    </li>)}
  </ul></WidgetRegistryContext.Provider>
}

function Contents({ view }: { view: ReleaseView }) {
  return <div className="mt-3 grid gap-6">
    {view.manifest.runtime && <DetailSection title="Integration">
      <dl>
        <DetailRow label="Name">{view.title}</DetailRow>
        <DetailRow label="Runs">Extension code in Haku’s sandbox, on this server</DetailRow>
        <DetailRow label="Refreshes">{view.manifest.runtime.live ? "As things change" : `Every ${view.manifest.runtime.refreshSeconds} seconds`}</DetailRow>
      </dl>
    </DetailSection>}
    {view.widgets && view.widgets.length > 0 && <DetailSection title="Widgets">
      <div className="p-4"><WidgetPreviews widgets={view.widgets} registry={view.registry} labelled /></div>
      <dl>
        {view.widgets.map(widget => <DetailRow key={widget.key} label={widget.title} mono
          meta={Object.values(widget.inputs).map(input => input.capability).join(", ") || "No inputs"}>
          {footprintList(widget).join(" · ")}
        </DetailRow>)}
      </dl>
    </DetailSection>}
  </div>
}

const releaseDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })

function Compatibility({ release }: { release: ReleaseSummary }) {
  if (release.compatibility === "compatible") return <StatusBadge tone="positive">Compatible</StatusBadge>
  if (release.compatibility === "incompatible") {
    return <StatusBadge tone="warning">{release.serverMajor ? `Needs Server ${release.serverMajor}` : "Incompatible"}</StatusBadge>
  }
  if (release.compatibility === "invalid") return <StatusBadge tone="danger">Not an extension</StatusBadge>
  return <StatusBadge>Not checked</StatusBadge>
}

/**
 * The repository's newest releases (K11): when each was published, whether it can run on this server, and which is
 * active. Check opens a release with every check, including its file digests; older tags can be checked by version.
 */
function Releases({ repository, releases, detail, inspected, onInspect }: {
  repository: string
  releases: ReturnType<typeof useReleases>
  detail?: ReturnType<typeof useExtensionDetail>["data"]
  inspected?: string
  onInspect: (version: string | null) => void
}) {
  const [version, setVersion] = useState("")
  const status = (item: ReleaseSummary) => item.version === detail?.release.version ? <StatusBadge tone="positive">Active</StatusBadge>
    : item.version === detail?.rollback?.version ? <StatusBadge>Rollback</StatusBadge>
    : item.version === inspected ? <StatusBadge tone="info">Checked</StatusBadge>
    : item.version === releases.data?.latestCompatible ? <StatusBadge>Newest compatible</StatusBadge> : null
  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = version.trim().replace(/^v/, "")
    if (next) onInspect(next)
  }
  return <div className="grid gap-4 pt-3">
    {releases.isPending && <p role="status" className="flex items-center gap-2 py-3 text-sm"><Spinner />Listing releases…</p>}
    {releases.isError && <p role="status" className="text-sm text-haku-secondary">
      Haku couldn’t list releases from GitHub right now. You can still check a release by its version.
    </p>}
    {releases.data && (releases.data.items.length ? <Table aria-label="Releases" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={columnLabel}>Version</TableHead>
          <TableHead scope="col" className={`hidden md:table-cell ${columnLabel}`}>Released</TableHead>
          <TableHead scope="col" className={columnLabel}>Compatibility</TableHead>
          <TableHead scope="col" className={`hidden sm:table-cell ${columnLabel}`}>Status</TableHead>
          <TableHead scope="col" className="w-0"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={tableBodyClasses}>
        {releases.data.items.map(item => <TableRow key={item.version}>
          <TableCell>
            <span className="flex flex-wrap items-center gap-2">{item.version}{item.prerelease && <StatusBadge>Prerelease</StatusBadge>}</span>
          </TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">{item.publishedAt ? releaseDate.format(new Date(item.publishedAt)) : "—"}</TableCell>
          <TableCell><Compatibility release={item} /></TableCell>
          <TableCell className="hidden sm:table-cell">{status(item)}</TableCell>
          <TableCell className="text-end">
            {item.version !== detail?.release.version && item.version !== inspected && item.compatibility === "compatible" && <Button variant="outline" size="sm"
              aria-label={`Check ${item.version}`} onClick={() => onInspect(item.version)}>Check</Button>}
          </TableCell>
        </TableRow>)}
      </TableBody>
    </Table> : <p className="text-sm text-haku-secondary">{repository} has no tagged releases on GitHub.</p>)}
    <form onSubmit={inspect} aria-label="Check another release">
      <Field className="gap-1.5">
        <FieldLabel className="font-normal text-haku-secondary">Check an older tagged release of {repository}</FieldLabel>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={version} onChange={event => setVersion(event.target.value)} placeholder="1.0.0" className="w-40" spellCheck={false} />
          <Button variant="outline" type="submit">Check release</Button>
        </div>
      </Field>
    </form>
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
  const runsCode = Boolean(preview.manifest.runtime)
  // The first extension that runs code shows the one-time notice before its permissions (HAK-203).
  const [noticeAccepted, setNoticeAccepted] = useState(false)
  const notice = runsCode && !preview.codeNoticeSeen && !noticeAccepted
  const widgets = preview.widgets.map(widget => widget.title).join(", ")
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!install.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { install.reset(); setNoticeAccepted(false) } }} finalFocus={finalFocus}
    title={notice ? "Extensions can run code on your Haku server" : `Install ${preview.manifest.title} ${preview.version}?`}
    description={notice ? `${preview.manifest.title} includes a program that runs on this server.` : runsCode
      ? "Haku checked this release. It runs a program on this server with the access below; nothing changes on displays until someone publishes its widgets."
      : "Haku checked this release. Installing adds its contents to this server; nothing changes on displays until someone publishes them."}
    footer={notice ? <>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" onClick={() => setNoticeAccepted(true)}>Continue</Button>
    </> : <>
      <Button variant="ghost" disabled={install.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      {/* mutateAsync resolves even if the dialog unmounts first, so the page always learns of the install. */}
      <Button variant="jade" loading={install.isPending} onClick={() => void install.mutateAsync(preview).then(() => {
        onInstalled()
        onOpenChange(false)
      }, () => {})}>{runsCode ? "Install and allow" : "Install"}</Button>
    </>}>
    {notice ? <CodeNotice /> : <>
    <dl className="-mx-4">
      <DetailRow label="Adds" meta={widgets || undefined}>{contentsLabel(preview.widgets.length, Boolean(preview.manifest.runtime))}</DetailRow>
      <DetailRow label="Source" meta={preview.curated ? "Curated" : "Custom"} mono>{preview.repository}</DetailRow>
      <DetailRow label="Digest" meta="Matches the release manifest" mono>{shortDigest(preview.manifestDigest)}</DetailRow>
      {!runsCode && <DetailRow label="Access" meta="No code runs on the server">Read-only</DetailRow>}
    </dl>
    <RuntimePermissions manifest={preview.manifest} />
    {runsCode && <Alert variant="info" className="mt-4">
      <StudioIcon icon={InformationCircleIcon} aria-hidden />
      <AlertTitle>Next, add a connection.</AlertTitle>
      <AlertDescription>In Integrations, choose Add integration, then {preview.manifest.title}.</AlertDescription>
    </Alert>}
    {install.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(install.error)}</AlertTitle>
    </Alert>}
    </>}
  </ResponsiveOverlay>
}

/** A host name that, when it has to wrap, breaks after a dot rather than mid-word. */
function Hostname({ host }: { host: string }) {
  const parts = host.split(".")
  return <>{parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 && <>.<wbr /></>}</Fragment>)}</>
}
