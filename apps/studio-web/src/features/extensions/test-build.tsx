import { AlertCircleIcon, FileUploadIcon } from "@hugeicons/core-free-icons"
import { RequestError } from "@haku/browser"
import { useRef, useState, type DragEvent, type RefObject } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import {
  contentsLabel, extensionPath, releaseChanges, releaseWidgets, useCheckForUpdates, useCheckTestBuild, useDeveloperMode, useInstalledExtensions,
  useInstalledWidgets, useInstallTestBuild, useAvailableUpdate, useSetDeveloperMode, type InstalledExtension, type TestBuildCheck, type TestBuildSource,
} from "./data"
import { Computers } from "./computers"
import { ExtensionIcon } from "./extension-icon"
import { AccessRow, Fact, NewAccess, RollbackButton, UpdateNowButton, useDisplayNames } from "./lifecycle"
import { CodeNotice, RuntimePermissions } from "./runtime-permissions"
import { inset, UpdateStatus } from "./updates"

const uploaded = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
export const uploadedAt = (at: string) => uploaded.format(new Date(at))

/** Checks a chosen .haku file, then shows what installing it changes, or why Haku can't (HAK-600). */
function useUpload(onDone: (message: string) => void) {
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [open, setOpen] = useState(false)
  const check = useCheckTestBuild()
  function take(next: File | undefined) {
    if (!next || check.isPending) return
    setFile(next)
    check.mutate(next, { onSettled: () => setOpen(true) })
  }
  return {
    trigger, checking: check.isPending, take, choose: () => input.current?.click(),
    element: <>
      <input ref={input} type="file" accept=".haku" hidden onChange={event => {
        take(event.target.files?.[0])
        event.target.value = "" // so the same file can be chosen again after packing it anew
      }} />
      {file && check.data && <TestBuildDialog key={check.data.manifestDigest} source={file} check={check.data} open={open} onOpenChange={setOpen}
        trigger={trigger} onDone={message => { setOpen(false); onDone(message) }} />}
      {file && check.isError && <Refused name={file.name} error={check.error} open={open} onOpenChange={setOpen} trigger={trigger}
        onChoose={() => input.current?.click()} />}
    </>,
  }
}

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void; trigger: RefObject<HTMLButtonElement | null> }

/** Why Haku can't install a build: a file, or one that waits on the computer named. */
export function Refused({ name, error, open, onOpenChange, trigger, onChoose }: DialogProps & { name: string; error: Error; onChoose?: () => void }) {
  const phone = useMediaQuery("(width < 768px)")
  // The first issue names the file to fix, such as a widget on another format.
  const issue = error instanceof RequestError ? error.problem.issues?.[0] : undefined
  const affected = useDisplayNames(error instanceof RequestError ? error.problem.affectedDisplayIds : undefined)
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => {}} finalFocus={() => trigger.current}
    title={`Haku can’t install this ${onChoose ? "file" : "build"}`} description={name}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
      {onChoose && <Button variant="outline" onClick={onChoose}>Choose another file</Button>}
    </>}>
    <Alert variant="error" role="alert"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      {/* A file haku pack didn't write has one issue, about the whole of it. */}
      <AlertTitle>{issue && !issue.path ? issue.message : fileProblem(error)}</AlertTitle>
      {issue?.path ? <AlertDescription className="wrap-anywhere">{issue.path.slice(1)}: {issue.message}</AlertDescription>
        : affected.length > 0 && <AlertDescription>{affected.join(", ")}</AlertDescription>}
    </Alert>
  </ResponsiveOverlay>
}

/** The messages for published releases speak of GitHub and publishers; a file is the Owner's own. */
export function fileProblem(error: Error) {
  switch (error instanceof RequestError ? error.problem.code : undefined) {
    case "INVALID_EXTENSION_MANIFEST":
    case "INVALID_EXTENSION_ARTIFACT":
    case "INVALID_EXTENSION_CAPABILITY":
      return "Part of the extension isn’t valid."
    case "INCOMPATIBLE_EXTENSION":
      return error instanceof RequestError && error.problem.needsHaku ? `It needs Haku ${error.problem.needsHaku} or newer.` : "It needs a newer version of Haku."
    case "EXTENSION_ARTIFACT_MISMATCH":
      return "A file doesn’t match its manifest. Pack the extension again."
    case "EXTENSION_CAPABILITY_CHANGED":
      return "It changes a capability that a published version defined. Give the changed one a new name, such as .v2."
    case "EXTENSION_SECRET_REDEFINED":
      return "It would send a secret you entered somewhere new. Ask for a new setting instead."
    case "EXTENSION_RELEASE_CHANGED":
      return "A newer build arrived. Check it and try again."
    case "EXTENSION_UPDATE_BLOCKED":
      return "Displays use widgets or photos this build doesn’t have. Change and publish them first."
    default:
      return problemMessage(error)
  }
}

export function TestBuildDialog({ source, check, open, onOpenChange, trigger, onDone }: DialogProps & { source: TestBuildSource; check: TestBuildCheck; onDone: (message: string) => void }) {
  const phone = useMediaQuery("(width < 768px)")
  const install = useInstallTestBuild()
  const computer = source instanceof File ? null : source.name
  const { manifest, replaces } = check
  const { title, version } = manifest
  const runsCode = Boolean(manifest.runtime)
  // The first extension that runs code shows the one-time notice before its permissions (HAK-203).
  const [noticeAccepted, setNoticeAccepted] = useState(false)
  const notice = runsCode && !check.codeNoticeSeen && !noticeAccepted
  const allow = check.runtimeWidening.length > 0
  const installed = useInstalledExtensions().data?.find(item => item.id === replaces?.id)
  const current = useInstalledWidgets(replaces ? manifest.id : undefined)
  const displays = useDisplayNames(check.displayIds)
  const back = replaces?.testBuild ? installed?.previousVersion : replaces?.version
  const changes = replaces && current ? releaseChanges(current, releaseWidgets(check.widgets.map(widget => widget.package)).widgets) : []

  const heading = !replaces ? `Install ${title} ${version} as a test build?`
    : replaces.testBuild ? `Replace the ${title} test build?` : `Replace ${title} ${replaces.version} with a test build?`
  const description = replaces ? back ? `You can go back to ${back} at any time.` : undefined
    : runsCode ? "It runs a program on this server with the access below." : undefined
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!install.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { install.reset(); setNoticeAccepted(false) } }} finalFocus={() => trigger.current}
    icon={notice ? undefined : <ExtensionIcon manifest={manifest} src={check.icon} />}
    title={notice ? "Extensions can run code on your Haku server" : heading}
    description={notice ? `${title} includes a program that runs on this server.` : description}
    footer={notice ? <>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" onClick={() => setNoticeAccepted(true)}>Continue</Button>
    </> : <>
      <Button variant="ghost" disabled={install.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" loading={install.isPending} onClick={() => void install.mutateAsync({ source, check })
        .then(() => onDone(`${title} ${version} is installed.`), () => {})}>
        {replaces ? allow ? "Replace and allow" : "Replace" : allow ? "Install and allow" : "Install"}
      </Button>
    </>}>
    {notice ? <CodeNotice /> : replaces ? <>
      {replaces.testBuild && <NewAccess version={version} items={check.runtimeWidening} />}
      <dl className="divide-y divide-haku-divider-subtle border-y border-haku-divider-subtle">
        <Fact label={computer ? "From" : "File"}>{source.name}</Fact>
        <Fact label="Version">{version}</Fact>
        <Fact label="Widgets">{changes.length ? changes.join(" · ") : current ? "Same widgets and sizes" : "Checking…"}</Fact>
        <Fact label="Displays">{displays.length ? `${displays.join(", ")} ${displays.length === 1 ? "changes" : "change"} right away` : "No published displays"}</Fact>
      </dl>
      {/* The first test build asks for everything again, as a file isn't the release that was allowed. */}
      {replaces.testBuild || !allow ? <AccessRow manifest={manifest} widened={allow} /> : <RuntimePermissions manifest={manifest} />}
    </> : <>
      <dl className="-mx-4">
        <DetailRow label="Adds" meta={check.widgets.map(widget => widget.title).join(", ") || undefined}>{contentsLabel(check.widgets.length, runsCode)}</DetailRow>
        <DetailRow label={computer ? "From" : "File"} meta={computer ? undefined : "Only install files you trust"}>{source.name}</DetailRow>
        <DetailRow label="Updates">{computer ? "Each time you save" : "Only when you upload a new build"}</DetailRow>
      </dl>
      <RuntimePermissions manifest={manifest} />
    </>}
    {install.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{fileProblem(install.error)}</AlertTitle>
    </Alert>}
  </ResponsiveOverlay>
}

/** "Upload" on a test build's page. Hidden while Developer mode is off, when the server refuses files. */
export function UploadButton({ onDone }: { onDone: (message: string) => void }) {
  const upload = useUpload(onDone)
  if (!useDeveloperMode().data) return null
  return <>
    <Button ref={upload.trigger} variant="jade" aria-label="Upload build" loading={upload.checking} onClick={upload.choose}><StudioIcon icon={FileUploadIcon} />Upload</Button>
    {upload.element}
  </>
}

/** The published versions a test build can make way for: GitHub's, and the one it replaced. */
export function PublishedVersion({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const published = useAvailableUpdate(extension.id)
  const check = useCheckForUpdates()
  // The version it replaced is a Go back away, which also brings back its data.
  const other = published.data?.version === extension.previousVersion ? null : published.data
  const none = extension.previousVersion ? "Nothing newer on GitHub" : "Not on GitHub yet"
  const row = "flex min-h-9 items-center justify-between gap-3 text-sm"
  return <div className="grid gap-2">
    <div className={row}>
      {other ? <><span>{other.version} is on GitHub</span>
        <UpdateNowButton extension={extension} label={`Install ${other.version}`} short onDone={onDone} /></>
        : <><p role="status" className="text-haku-secondary">{published.isPending || check.isPending ? "Checking…" : published.isError ? "Couldn’t check GitHub" : none}</p>
          <Button variant="ghost" size="sm" className="-me-2" loading={check.isPending} onClick={() => check.mutate([extension.id])}>Check now</Button></>}
    </div>
    {extension.previousVersion && <div className={row}><span>{extension.previousVersion} was here before</span><RollbackButton extension={extension} onDone={onDone} /></div>}
  </div>
}

/** Developer mode (HAK-600): off for most homes, so a file that runs code can't be installed by accident. */
export function Developer({ installed }: { installed: InstalledExtension[] }) {
  const mode = useDeveloperMode()
  const setMode = useSetDeveloperMode()
  const [notice, setNotice] = useState("")
  const [over, setOver] = useState(false)
  const upload = useUpload(setNotice)
  if (mode.data === undefined) return null
  const builds = installed.filter(item => item.testBuild)
  const drop = {
    onDragOver: (event: DragEvent) => { event.preventDefault(); setOver(true) },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); setNotice(""); upload.take(event.dataTransfer.files[0]) },
  }
  return <section aria-labelledby="developer-mode" className="border-b border-haku-divider-subtle">
    <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 py-5", inset)}>
      <div className="min-w-0 flex-1">
        <h2 id="developer-mode" className="text-sm font-medium">Developer mode</h2>
        <p className="mt-1 text-sm text-haku-secondary">Try extensions before they’re published.</p>
      </div>
      <Switch aria-labelledby="developer-mode" checked={setMode.isPending ? setMode.variables : mode.data} disabled={setMode.isPending}
        onCheckedChange={checked => { setNotice(""); setMode.mutate(checked) }} />
    </header>
    {setMode.isError && <div className={cn("pb-5", inset)}><Alert variant="error" role="alert">{problemMessage(setMode.error)}</Alert></div>}
    {(mode.data || builds.length > 0) && <div className={cn("grid gap-2 pb-6", inset)}>
      {mode.data && <div {...drop} className={cn("flex flex-wrap items-center justify-center gap-3 rounded-xl border border-dashed border-haku-divider px-4 py-7 text-sm text-haku-secondary",
        over && "border-haku-positive bg-haku-raised")}>
        <span className="max-md:hidden">Drop a .haku file here, or</span>
        <Button ref={upload.trigger} variant="outline" loading={upload.checking} onClick={() => { setNotice(""); upload.choose() }}>
          <StudioIcon icon={FileUploadIcon} />Choose file
        </Button>
      </div>}
      {notice && <p role="status" className="pt-2 text-sm text-haku-secondary">{notice}</p>}
      {mode.data && <Computers onDone={setNotice} />}
      {builds.length > 0 && <h3 className="mt-6 text-sm font-medium">Test builds</h3>}
      {builds.length > 0 && <ul aria-label="Test builds" className="divide-y divide-haku-divider-subtle">{builds.map(item => <li key={item.id} className="flex min-h-16 items-center gap-3 py-2.5">
        <ExtensionIcon size={32} manifest={item.manifest} />
        <span className="min-w-0 flex-1">
          <Link to={extensionPath(item.repository)} className="block truncate text-sm hover:underline">{item.manifest.title}</Link>
          <span className="block truncate text-xs text-haku-secondary">{uploadedAt(item.testBuild!.uploadedAt)}</span>
        </span>
        <UpdateStatus extension={item} />
        <span className="min-w-14 text-end font-mono text-xs text-haku-secondary tabular-nums max-sm:hidden">{item.activeVersion}</span>
      </li>)}</ul>}
    </div>}
    {upload.element}
  </section>
}
