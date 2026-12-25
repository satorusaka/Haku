import { useQueryClient } from "@tanstack/react-query"
import { RequestError } from "@haku/browser"
import { compareVersions, type V1ExtensionManifest } from "@haku/contracts"
import type { WidgetManifest, WidgetRegistry } from "@haku/contracts/widgets"
import { registryOf } from "@haku/browser/widget-runtime"
import {
  Add01Icon,
  AlertCircleIcon,
  ArrowRight01Icon,
  ArrowUpRight01Icon as ArrowUpRightIcon,
  CheckmarkCircle02Icon as CircleCheckIcon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, useLocation, useParams, useSearchParams } from "react-router"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { dotted } from "@/components/haku/dotted"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { PageName } from "@/features/studio-shell"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { LabelBadge, StatusBadge } from "@/shell/status-badge"
import {
  contentsLabel, extensionPath, listedExtensionTitle, releaseWidgets, shortDigest, useExtensionDetail, useExtensionImpact, useInstall, useInstalledExtensions, useInstalledWidgets,
  useLiveComputer, useReleasePreview, useReleases, type ExtensionPreview, type InstalledExtension, type ReleaseSummary,
} from "./data"
import { AccessList } from "./access-list"
import { WaitingBuildAlert } from "./computers"
import { ExtensionConnections } from "./connections"
import { ExtensionIcon } from "./extension-icon"
import { ExtensionActions, RollbackButton, UpdateNowButton, useDisplayNames } from "./lifecycle"
import { GitHubReleaseLink, releaseDate, ReleaseNotes, Version, VersionLine, VersionsBetween } from "./release-notes"
import { CodeNotice, RuntimePermissions } from "./runtime-permissions"
import { candidateNote, inset, SkipButton, UpdateRule } from "./updates"
import { PublishedVersion, UploadButton, uploadedAt } from "./test-build"
import { WidgetStrip } from "./widget-strip"
import { ButtonSkeleton, Loading, TextSkeleton } from "@/components/haku/loading"
import { DescriptionSkeleton, ReleaseSkeleton, StripSkeleton, VersionLinesSkeleton } from "@/features/skeletons/extensions"

/** What the page shows about one release, whether it comes from GitHub (a preview) or from this server (installed). */
type ReleaseView = {
  title: string
  version: string
  curated: boolean
  digest: string
  /** A test build has none. */
  commit: string | null
  /** Widgets drawn from their own preview data like the Add widgets picker. */
  widgets: WidgetManifest[] | undefined
  /** Titles of widgets on another format in an older release: listed, not drawn. */
  older: string[]
  widgetCount: number
  manifest: V1ExtensionManifest
  /** A release that isn't installed draws its widgets against its own capabilities (HAK-362); else the installed ones. */
  registry?: WidgetRegistry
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

/**
 * Failed checks (K10) and incompatible releases (K11) are answers about the release, shown in place of its details.
 * K10 names the file whose digest didn't match; K11 names the Haku it needs and the newest release that fits.
 */
function releaseProblem(error: unknown, version: string | undefined) {
  const problem = error instanceof RequestError ? error.problem : undefined
  const code = problem?.code
  if (code === "INCOMPATIBLE_EXTENSION") {
    const needs = problem?.needsHaku
    return {
      tone: "warning" as const, incompatible: true,
      title: `${version ? `Version ${version}` : "This release"} needs ${needs ? `Haku ${needs} or newer` : "a newer Haku"}.`,
      description: needs ? "Update Haku to install it." : "It uses settings this version doesn’t support yet.",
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
  const client = useQueryClient()
  const installedList = useInstalledExtensions()
  const installed = installedList.data?.find(item => item.repository === repository)
  const testBuild = installed?.testBuild
  const live = useLiveComputer(installed)
  const detail = useExtensionDetail(installed?.id)
  const installedWidgets = useInstalledWidgets(installed?.packageKey)
  const wantsPreview = installedList.isSuccess && (!installed || (version !== undefined && (version !== installed.activeVersion || Boolean(installed.testBuild))))
  const preview = useReleasePreview(repository, version, wantsPreview)
  const [tab, setTab] = useState("overview")
  const [installing, setInstalling] = useState(false)
  const [notice, setNotice] = useState("")
  // Set by "Install … instead" (K11) and by Install in Discover: opens the install dialog once that release passes its checks.
  const { state } = useLocation() as { state: { install?: string } | null }
  const [installAfterCheck, setInstallAfterCheck] = useState(state?.install ?? null)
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
  const inspecting = Boolean(installed) && wantsPreview
  const candidate = installed?.update.candidate
  const loading = installedList.isPending || (wantsPreview ? preview.isPending : Boolean(installed) && detail.isPending)
  const failure = wantsPreview ? preview.error : installed ? detail.error : installedList.error
  const problem = failure ? releaseProblem(failure, version) : null
  const known = view?.title ?? installed?.manifest.title ?? listedExtensionTitle(client, repository)
  const title = known ?? repository
  // Most extensions have widgets, so there is room for them until it's known.
  const previews = view ? view.widgetCount > 0 : loading
  // The newest release that works here, offered when the one asked for doesn't (K11).
  const fallback = problem?.incompatible && releases.data?.latestCompatible !== version ? releases.data?.latestCompatible ?? null : null
  useEffect(() => {
    if (installAfterCheck && preview.data?.version === installAfterCheck && !installed) {
      setInstallAfterCheck(null)
      setInstalling(true)
      // Forgets Discover's request, so a reload doesn't ask again.
      if (state?.install) setParams(params, { replace: true })
    }
  }, [installAfterCheck, preview.data, installed, state, params, setParams])

  return <>
    <PageName title={title} page={installed ? "installed" : "discover"}
      parentLabel={installed ? "Installed" : "Discover"} parentTo={installed ? "/extensions/installed" : "/extensions"} />
    <div className="flex-1 pb-10">
      {((justInstalled && installed) || problem || notice) && <div className={cn("grid gap-3 border-b border-haku-divider-subtle py-4", inset)}>
        {justInstalled && installed && <Alert variant="success" role="status">
          <StudioIcon icon={CircleCheckIcon} aria-hidden />
          <AlertTitle>{installed.manifest.title} {installed.activeVersion} is installed.</AlertTitle>
          <AlertDescription>{installed.manifest.runtime
            ? "Set up a connection so Editors can use the widgets with its resources."
            : "Its widgets are in the editor’s Add widgets picker."}</AlertDescription>
        </Alert>}
        {notice && <p role="status" className="text-sm text-haku-secondary">{notice}</p>}
        {problem && <Alert variant={problem.tone} role="alert">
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
      </div>}
      {installed && <WaitingBuildAlert extension={installed} onDone={setNotice} />}
      <section aria-label="About" className={cn("grid border-b border-haku-divider-subtle", previews && "lg:grid-cols-[26rem_minmax(0,1fr)]")}>
        <div className={cn("flex min-w-0 flex-col py-6 lg:py-8", inset, previews && "border-haku-divider-subtle lg:border-e")}>
          <div className="flex items-center gap-4">
            <ExtensionIcon size={64} manifest={view?.manifest ?? installed?.manifest ?? { repository, version: "" }} />
            <div className="min-w-0">
              <h1 className="wrap-anywhere text-2xl leading-7 font-normal">{known ?? (loading ? <TextSkeleton className="w-44" /> : repository)}</h1>
              <a href={`https://github.com/${repository}`} target="_blank" rel="noreferrer" aria-label={`${repository} on GitHub`}
                className="mt-1 inline-flex items-center gap-1 text-xs text-haku-secondary hover:text-foreground">
                {owner.toLowerCase()}<StudioIcon icon={ArrowUpRightIcon} aria-hidden className="size-3.5" />
              </a>
            </div>
          </div>
          {!view && loading && <DescriptionSkeleton />}
          {view?.manifest.description && <p className="mt-5 text-sm leading-5 text-haku-secondary">{view.manifest.description}</p>}
          <div className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono tabular-nums lg:mt-auto lg:pt-8">
            <div className="text-3xl leading-none">{view?.version ?? version ?? installed?.activeVersion ?? (loading ? <TextSkeleton className="w-28" /> : "—")}</div>
            {testBuild && !inspecting && <StatusBadge tone={live ? "positive" : "info"}>{live ? "Live" : "Test build"}</StatusBadge>}
            {installed && inspecting ? <span className="text-sm text-haku-secondary">{testBuild ? "Test build" : installed.activeVersion} installed</span>
              : candidate && candidate.waiting !== "releaseRemoved" ? <span className="text-sm text-haku-secondary">→ {candidate.version} available</span> : null}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {installed ? <>
              {inspecting ? <Button variant="outline" render={<Link to={extensionPath(repository)} />}>Back to {testBuild ? "test build" : installed.activeVersion}</Button>
                : candidate && candidate.waiting !== "releaseRemoved" && <UpdateNowButton extension={installed} onDone={setNotice} />}
              {testBuild && !inspecting && !live && <UploadButton onDone={setNotice} />}
              {installed.manifest.runtime && <Button variant={testBuild || candidate || inspecting ? "outline" : "jade"} className={cn((candidate || inspecting) && "max-sm:hidden")} render={<Link to={`/integrations/new?extension=${installed.id}`} />}>
                <StudioIcon icon={Add01Icon} />Set up connection
              </Button>}
              <ExtensionActions extension={installed} variant="outline" onDone={message => {
                setNotice(message)
                // After removal the page shows the catalog release again.
                if (message.endsWith("was removed.")) setParams({}, { replace: true })
              }} />
            </> : installedList.isPending ? <ButtonSkeleton className="w-32" /> : <>
              <Button ref={installTrigger} variant="jade" disabled={!preview.data} onClick={() => setInstalling(true)}>
                <StudioIcon icon={Add01Icon} />{preview.data ? `Install ${preview.data.version}` : version ? `Install ${version}` : "Install"}
              </Button>
              {fallback && <Button variant="outline" onClick={() => { setInstallAfterCheck(fallback); setParams({ version: fallback }, { replace: true }) }}>
                Install {fallback} instead
              </Button>}
            </>}
          </div>
        </div>
        {previews && <div className={cn("grid h-64 border-haku-divider-subtle max-lg:order-first max-lg:border-b sm:h-80 lg:h-[22rem]", dotted)}>
          {!view?.widgets ? <Loading label="previews" className="grid"><StripSkeleton /></Loading>
            : view.widgets.length ? <WidgetStrip key={view.version} widgets={view.widgets} registry={view.registry} className="h-full py-7 lg:py-14" />
            : <p className="place-self-center px-6 text-sm text-haku-secondary">{view.older.length ? "This release’s widgets use an older format." : "No previews"}</p>}
        </div>}
      </section>
      <Tabs value={tab} onValueChange={value => setTab(String(value))} className="gap-0">
        <div className="border-b border-haku-divider-subtle px-4 sm:px-6 lg:px-[1.875rem]">
          <TabsList variant="underline" aria-label="Extension details">
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="releases">Releases{Boolean(releases.data?.items.length) && releases.data && ` · ${releases.data.items.length}`}</TabsTab>
          </TabsList>
        </div>
        <TabsPanel value="overview">
          {loading ? <ReleaseSkeleton />
            : view && <Overview view={view} repository={repository} releases={releases.data?.items} installed={inspecting ? undefined : installed}
              rollback={inspecting ? undefined : detail.data?.rollback?.version} onReleases={() => setTab("releases")} onDone={setNotice} />}
        </TabsPanel>
        <TabsPanel value="releases">
          <Releases repository={repository} releases={releases} installed={installed} rollback={detail.data?.rollback?.version} inspected={wantsPreview ? version : undefined}
            onDone={setNotice} onInspect={next => {
              setParams(next !== installed?.activeVersion || testBuild ? { version: next } : {}, { replace: true })
              setTab("overview")
            }} />
        </TabsPanel>
      </Tabs>
    </div>
    {preview.data && !installed && <InstallDialog preview={preview.data} open={installing} onOpenChange={setInstalling}
      onInstalled={() => { setJustInstalled(true); if (version) setParams({}, { replace: true }) }}
      finalFocus={() => installTrigger.current} />}
  </>
}

const Heading = ({ title, detail, children }: { title: string; detail?: string | null; children?: ReactNode }) =>
  <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
    <h2 className="text-lg leading-6 font-medium">{title}</h2>
    {detail && <span className="text-sm text-haku-secondary">{detail}</span>}
    {children && <span className="ms-auto flex gap-1">{children}</span>}
  </div>

const Side = ({ title, children }: { title: string; children: ReactNode }) =>
  <section aria-label={title} className="border-b border-haku-divider-subtle px-4 py-6 last:border-b-0 sm:px-6">
    <h2 className="mb-3 text-sm font-medium">{title}</h2>{children}
  </section>

const Fact = ({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) =>
  <><dt className="text-haku-secondary">{label}</dt><dd className={cn("min-w-0 wrap-anywhere", mono && "font-mono text-xs leading-5")}>{children}</dd></>

function UsedOn({ extension }: { extension: InstalledExtension }) {
  const impact = useExtensionImpact(extension.id)
  const names = useDisplayNames(impact.data?.displayIds)
  return <Side title="Used on">
    {names.length ? <ul className="grid gap-2.5 text-sm">{names.map((name, index) => <li key={index} className="truncate">{name}</li>)}</ul>
      : <p className="text-sm text-haku-secondary">{impact.isPending ? "Checking…" : impact.isError ? "Couldn’t check displays." : "No published displays"}</p>}
  </Side>
}

/** What's new, what it can reach and its connections, with its rule, displays and release beside them. */
function Overview({ view, repository, releases, installed, rollback, onReleases, onDone }: {
  view: ReleaseView
  repository: string
  releases?: ReleaseSummary[]
  /** The installed extension, unless the page shows another of its releases. */
  installed?: InstalledExtension
  rollback?: string
  onReleases: () => void
  onDone: (message: string) => void
}) {
  const testBuild = installed?.testBuild
  const candidate = installed?.update.candidate
  const release = releases?.find(item => item.version === view.version)
  return <div className="grid border-b border-haku-divider-subtle lg:grid-cols-[minmax(0,1fr)_22rem]">
    <div className="min-w-0 divide-y divide-haku-divider-subtle border-haku-divider-subtle lg:border-e [&>section]:px-4 [&>section]:py-7 sm:[&>section]:px-6 lg:[&>section]:ps-10">
      {!testBuild && <section aria-label="What’s new">
        <Heading title="What’s new" detail={candidate ? candidateNote(candidate) : release?.publishedAt && `${view.version} · ${releaseDate.format(new Date(release.publishedAt))}`}>
          {installed && candidate && <SkipButton extension={installed} />}
          <Button variant="ghost" className="-me-2" onClick={onReleases}>All releases<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>
        </Heading>
        {installed && candidate
          ? candidate.waiting !== "releaseRemoved" && <div className="-ms-3"><VersionsBetween repository={repository} installed={installed.activeVersion} target={candidate.version} openCount={1} /></div>
          : release?.notes.length ? <ReleaseNotes notes={release.notes} className="mt-3" /> : <p className="mt-2 text-sm text-haku-secondary">No release notes</p>}
      </section>}
      <section aria-label="Access">
        <Heading title="Access" detail={view.manifest.runtime ? "Runs in Haku’s sandbox" : null} />
        <AccessList manifest={view.manifest} />
      </section>
      {installed?.manifest.runtime && <ExtensionConnections extensionId={installed.id} />}
    </div>
    <aside className="max-lg:border-t max-lg:border-haku-divider-subtle">
      {installed && <>
        {testBuild ? <Side title="Published version"><PublishedVersion extension={installed} onDone={onDone} /></Side>
          : <Side title="Updates"><UpdateRule extension={installed} /></Side>}
        <UsedOn extension={installed} />
      </>}
      <Side title={testBuild ? "Test build" : installed ? "Installed release" : "Release"}>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5 text-sm">
          <Fact label="Version">{view.version}</Fact>
          {!testBuild && release?.publishedAt && <Fact label="Released">{releaseDate.format(new Date(release.publishedAt))}</Fact>}
          <Fact label="Contains">{contentsLabel(view.widgetCount, Boolean(view.manifest.runtime))}</Fact>
          {view.manifest.runtime && <Fact label="Refreshes">{view.manifest.runtime.live ? "As things change" : `Every ${view.manifest.runtime.refreshSeconds} seconds`}</Fact>}
          {view.older.length > 0 && <Fact label="Not shown">{view.older.join(", ")} (older format)</Fact>}
          {testBuild?.computer ? <><Fact label="From">{testBuild.computer}</Fact><Fact label="Last build">{uploadedAt(testBuild.uploadedAt)}</Fact></>
            : testBuild ? <><Fact label="File">{testBuild.file}</Fact><Fact label="Uploaded">{uploadedAt(testBuild.uploadedAt)}</Fact></>
            : <Fact label="Source">{view.curated ? "Haku catalog" : "Your repository"}</Fact>}
          <Fact label="Repository">{repository}</Fact>
          {!testBuild && rollback && <Fact label="Rollback">{rollback} kept</Fact>}
          <Fact label="Digest" mono>{shortDigest(view.digest)}</Fact>
          {view.commit && <Fact label="Commit" mono>{view.commit.slice(0, 7)}</Fact>}
        </dl>
      </Side>
    </aside>
  </div>
}

/**
 * The repository's newest releases with their notes, grouped around the installed one. View opens a release with every
 * check, including its file digests; older tags can be checked by version.
 */
function Releases({ repository, releases, installed, rollback, inspected, onInspect, onDone }: {
  repository: string
  releases: ReturnType<typeof useReleases>
  installed?: InstalledExtension
  rollback?: string
  inspected?: string
  onInspect: (version: string) => void
  onDone: (message: string) => void
}) {
  const [version, setVersion] = useState("")
  const items = releases.data?.items ?? []
  // A test build is none of the releases, even with the version of one.
  const active = installed?.testBuild ? undefined : installed?.activeVersion
  const candidate = installed?.update.candidate
  // compareVersions sorts newest first, so a newer release compares below zero.
  const groups = active === undefined ? [{ title: "Releases", items }] : [
    { title: "Newer than yours", items: items.filter(item => compareVersions(item.version, active) < 0) },
    { title: "Installed", items: items.filter(item => item.version === active) },
    { title: "Older", items: items.filter(item => compareVersions(item.version, active) > 0) },
  ].filter(group => group.items.length)
  function badge(item: ReleaseSummary) {
    return <>
      {item.prerelease && <LabelBadge>Prerelease</LabelBadge>}
      {item.compatibility === "incompatible" && <StatusBadge tone="warning">{item.needsHaku ? `Needs Haku ${item.needsHaku}` : "Needs a newer Haku"}</StatusBadge>}
      {item.compatibility === "invalid" && <StatusBadge tone="danger">Not an extension</StatusBadge>}
      {item.version === inspected ? <StatusBadge tone="info">Viewing</StatusBadge>
        : !installed && item.version === releases.data?.latestCompatible && <LabelBadge>Newest compatible</LabelBadge>}
    </>
  }
  function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = version.trim().replace(/^v/, "")
    if (next) onInspect(next)
  }
  return <>
    {releases.isPending && <Loading label="releases" className={inset}><VersionLinesSkeleton versions={3} /></Loading>}
    {releases.isError && <p role="status" className={cn("py-6 text-sm text-haku-secondary", inset)}>
      {installed?.testBuild && releases.error instanceof RequestError && releases.error.problem.code === "INVALID_EXTENSION_SOURCE" ? "Not on GitHub yet"
        : "Haku couldn’t list releases from GitHub right now. You can still check a release by its version."}
    </p>}
    {releases.data && !items.length && <p className={cn("py-6 text-sm text-haku-secondary", inset)}>{repository} has no tagged releases on GitHub.</p>}
    {items.length > 0 && groups.map(group => <section key={group.title} aria-label={group.title} className={cn("border-b border-haku-divider-subtle pt-6 pb-1", inset)}>
      <Heading title={group.title}>
        {group.title === "Newer than yours" && installed && candidate && candidate.waiting !== "releaseRemoved" && <UpdateNowButton extension={installed} onDone={onDone} />}
      </Heading>
      <div className="-ms-3"><VersionLine label={group.title}>
        {group.items.map(item => <Version key={item.version} release={item} open={group.title !== "Older"} badge={badge(item)}
          tone={item.version === active ? "installed" : item.version === candidate?.version ? "available" : "other"}
          action={<>
            <GitHubReleaseLink repository={repository} version={item.version} />
            {item.version === rollback && installed ? <RollbackButton extension={installed} onDone={onDone} />
              : item.version !== active && item.version !== inspected && item.compatibility === "compatible"
                && <Button variant="ghost" size="sm" aria-label={`View ${item.version}`} onClick={() => onInspect(item.version)}>View</Button>}
          </>} />)}
      </VersionLine></div>
    </section>)}
    <form onSubmit={inspect} aria-label="Check another release" className={cn("border-b border-haku-divider-subtle py-5", inset)}>
      <Field className="flex-row flex-wrap items-center gap-2">
        <FieldLabel className="me-2 font-normal text-haku-secondary">Older release</FieldLabel>
        <Input value={version} onChange={event => setVersion(event.target.value)} placeholder="1.0.0" className="w-32" spellCheck={false} />
        <Button variant="outline" type="submit">Check</Button>
      </Field>
    </form>
  </>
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
      ? "It runs a program on this server with the access below."
      : undefined}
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
