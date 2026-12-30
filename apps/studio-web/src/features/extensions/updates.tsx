import { CheckmarkCircle02Icon, PuzzleIcon, ReloadIcon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { Fragment, useId, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { DottedGap } from "@/components/haku/dotted"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Select, SelectItem, SelectPopup, SelectPrimitive } from "@/components/ui/select"
import { Fact, Facts, SideSection } from "@/features/integrations/side-section"
import { cn } from "@/lib/utils"
import {
  extensionPath, useCheckForUpdates, useGitHubAccount, useInstalledExtensions, useSetExtensionUpdatePolicy,
  useLiveComputer, useSkipVersion, useUpdatePolicy, type InstalledExtension, type UpdatePolicy, type UpdateState,
} from "./data"
import { ExtensionIcon } from "./extension-icon"
import { gitHubAccountLink } from "./github-account"
import { UpdateNowButton } from "./lifecycle"
import { UpdateAllButton } from "./update-all"
import { VersionsBetween } from "./release-notes"
import { LastCheckSkeleton, UpdateBlocksSkeleton } from "@/features/skeletons/extensions"

const policyLabels: Record<UpdatePolicy, string> = { automatic: "Automatically", notify: "Notify me" }

type Waiting = NonNullable<UpdateState["candidate"]>["waiting"]

/** Why an update waits for the Owner, in a few words. */
export function waitingNote(waiting: Waiting) {
  switch (waiting) {
    case "major": return "New major version"
    case "minor": return "Adds features"
    case "permissions": return "Asks for more access"
    case "settings": return "Changes settings"
    case "releaseChanged": return "Release changed on GitHub"
    case "releaseRemoved": return "Release deleted on GitHub"
    case "refused": return "Couldn’t install"
    default: return null
  }
}

/**
 * The first moment in the quiet window (3–5 AM) at or after `after`, in this browser's time. The server uses the
 * household's time zone, which is usually the same.
 */
export function nextQuietWindow(after: Date) {
  const at = new Date(after)
  const hour = at.getHours()
  if (hour >= 3 && hour < 5) return at
  if (hour >= 5) at.setDate(at.getDate() + 1)
  at.setHours(3, 0, 0, 0)
  return at
}

const dayAndHour = (at: Date) => at.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })
const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
const recent = (update: UpdateState, now = Date.now()) =>
  update.lastEvent && now - Date.parse(update.lastEvent.at) < 7 * 24 * 60 * 60_000 ? update.lastEvent : null

/** What an installed extension's updates are doing, under its name in the installed list. */
export function updateStatus(update: UpdateState): { label: string; tone: "neutral" | "positive" | "warning" | "info" | "danger" } {
  const { candidate } = update
  if (update.blocked) return { label: "Blocked", tone: "danger" }
  if (update.outdated) return { label: "Needs an update", tone: "warning" }
  if (candidate?.waiting === "releaseRemoved") return { label: `${candidate.version} withdrawn`, tone: "warning" }
  if (candidate?.waiting) return { label: `${candidate.version} waits for you`, tone: "warning" }
  if (candidate) return { label: candidate.appliesAfter ? `Updates to ${candidate.version}` : `Update ${candidate.version}`, tone: "info" }
  const last = recent(update)
  if (last?.kind === "rolledBack") return { label: `Rolled back to ${last.to}`, tone: "warning" }
  if (update.problem) return { label: "Check failed", tone: "warning" }
  if (!update.checkedAt) return { label: "Not checked yet", tone: "neutral" }
  return { label: "Up to date", tone: "positive" }
}

const statusDots = { neutral: "bg-haku-tertiary", positive: "bg-haku-positive", warning: "bg-warning", info: "bg-info", danger: "bg-destructive" }
/** A state in small text with its colour as a dot. */
export function Status({ tone, children }: { tone: keyof typeof statusDots; children: ReactNode }) {
  return <span className="inline-flex max-w-full items-center gap-1.5 text-xs leading-4 text-haku-secondary">
    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusDots[tone])} /><span className="truncate">{children}</span>
  </span>
}

export function UpdateStatus({ extension }: { extension: InstalledExtension }) {
  const live = useLiveComputer(extension)
  if (live) return <Status tone="positive">Live</Status>
  if (extension.testBuild && !extension.update.outdated) return <Status tone="info">Test build</Status>
  const status = updateStatus(extension.update)
  return <Status tone={status.tone}>{status.label}</Status>
}

function lastChecked(installed: InstalledExtension[]) {
  const times = installed.flatMap(item => item.update.checkedAt ? [Date.parse(item.update.checkedAt)] : [])
  return times.length ? `Checked ${when(new Date(Math.max(...times)).toISOString())}` : "Not checked yet"
}

export const inset = "px-4 sm:px-6 lg:px-10"

/** What happens to a waiting update, in a few words: why it waits, or when it installs. */
export function candidateNote(candidate: NonNullable<UpdateState["candidate"]>) {
  return waitingNote(candidate.waiting)
    ?? (candidate.appliesAfter ? `Installs ${dayAndHour(nextQuietWindow(new Date(candidate.appliesAfter)))}` : null)
}

export function eventLabel(event: NonNullable<UpdateState["lastEvent"]>) {
  return `${event.kind === "rolledBack" ? "Rolled back" : "Updated"} from ${event.from} to ${event.to}`
}

/** Extensions › Updates (HAK-593): a block for each update with every version it brings, then what changed lately and what's skipped. */
export function UpdatesPage({ query }: { query: ReturnType<typeof useInstalledExtensions> }) {
  const check = useCheckForUpdates()
  const github = useGitHubAccount()
  const [notice, setNotice] = useState("")
  const installed = query.data ?? []
  const available = installed.filter(item => item.update.candidate)
  const updatable = available.filter(item => item.update.candidate!.waiting !== "releaseRemoved")
  const changes = installed.filter(item => recent(item.update)).sort((a, b) => Date.parse(b.update.lastEvent!.at) - Date.parse(a.update.lastEvent!.at))
  const skipped = installed.flatMap(item => item.update.skipped.map(version => ({ item, version })))
  const failed = check.data?.length ?? 0
  const limited = installed.some(item => item.update.problem === "GITHUB_RATE_LIMITED") && github.data?.configured && !github.data.account
  return <>
    <PageHeader title="Updates" actions={!query.isError && <>
      {query.isPending ? <LastCheckSkeleton /> : <p role="status" className={cn("self-center text-sm text-haku-secondary", updatable.length > 1 && "max-sm:w-full")}>
        {check.isPending ? "Checking…" : check.isSuccess && !failed ? "Checked just now" : failed ? `${failed} ${failed === 1 ? "check" : "checks"} didn’t finish` : lastChecked(installed)}
      </p>}
      <Button variant="outline" loading={check.isPending} disabled={!installed.length} onClick={() => check.mutate(installed.map(item => item.id))}>
        <StudioIcon icon={ReloadIcon} />Check now
      </Button>
      <UpdateAllButton waiting={updatable} onDone={setNotice} />
    </>}>
      {limited && <p className="mt-2 text-sm text-haku-secondary"><Link className="text-foreground underline underline-offset-2" to={gitHubAccountLink}>Connect GitHub</Link> to check on time</p>}
      {notice && <p role="status" className="mt-2 text-sm text-haku-secondary">{notice}</p>}
    </PageHeader>
    {query.isPending ? <UpdateBlocksSkeleton />
      : query.isError ? <div className={inset}><Alert variant="error" role="alert">{problemMessage(query.error)}</Alert></div>
      : <div className="border-t border-haku-divider-subtle pb-10">
        {!installed.length ? <div className={cn("py-6", inset)}><EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="No extensions installed"
          action={<Button variant="jade" render={<Link to="/extensions" />}>Discover extensions</Button>} /></div>
          : !available.length && <div className={cn("py-6", inset)}><EmptyState icon={<StudioIcon icon={CheckmarkCircle02Icon} />} title={installed.some(item => item.update.outdated || item.update.blocked) ? "No updates found" : "Everything’s up to date"} /></div>}
        {available.map(item => <Fragment key={item.id}>
          <UpdateBlock extension={item} onDone={setNotice} />
          <DottedGap />
        </Fragment>)}
        {(changes.length > 0 || skipped.length > 0) && <section aria-label="History" className={cn("border-b border-haku-divider-subtle pt-6 pb-3", !available.length && "border-t", inset)}>
          <h2 className="text-sm font-medium">History</h2>
          <ul className="mt-2 divide-y divide-haku-divider-subtle">
            {changes.map(item => <HistoryRow key={item.id} extension={item} detail={`${eventLabel(item.update.lastEvent!)} · ${when(item.update.lastEvent!.at)}`} />)}
            {skipped.map(({ item, version }) => <HistoryRow key={item.id + version} extension={item} detail={`${version} skipped`}>
              <AllowAgain extension={item} version={version} />
            </HistoryRow>)}
          </ul>
        </section>}
      </div>}
  </>
}

function UpdateBlock({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const candidate = extension.update.candidate!
  const removed = candidate.waiting === "releaseRemoved"
  const note = candidateNote(candidate)
  return <section aria-label={extension.manifest.title}>
    <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-haku-raised py-5", inset)}>
      <ExtensionIcon manifest={extension.manifest} />
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="text-lg leading-6 font-medium"><Link to={extensionPath(extension.repository)} className="hover:underline">{extension.manifest.title}</Link></h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-haku-secondary">
          <span className="font-mono text-[13px] tabular-nums">{extension.activeVersion} → <span className="text-foreground">{candidate.version}</span></span>
          {note && <span>· {note}</span>}
        </p>
      </div>
      <div className="flex gap-2 max-sm:flex-row-reverse max-sm:justify-end">
        <SkipButton extension={extension} />
        {!removed && <UpdateNowButton extension={extension} onDone={onDone} />}
      </div>
    </header>
    {!removed && <div className={inset}><VersionsBetween repository={extension.repository} installed={extension.activeVersion} target={candidate.version} /></div>}
  </section>
}

function HistoryRow({ extension, detail, children }: { extension: InstalledExtension; detail: string; children?: ReactNode }) {
  return <li className="flex min-h-14 items-center gap-4 py-2">
    <ExtensionIcon manifest={extension.manifest} size={28} />
    <span className="min-w-0 flex-1 text-sm">
      <Link to={extensionPath(extension.repository)} className="block truncate hover:underline">{extension.manifest.title}</Link>
      <span className="block text-xs text-haku-secondary">{detail}</span>
    </span>
    {children}
  </li>
}

/** Skips the waiting version, or dismisses one that GitHub no longer has. */
export function SkipButton({ extension }: { extension: InstalledExtension }) {
  const candidate = extension.update.candidate!
  const skip = useSkipVersion(extension.id)
  return <Button variant="ghost" loading={skip.isPending} onClick={() => skip.mutate({ version: candidate.version, skip: true })}>
    {candidate.waiting === "releaseRemoved" ? "Dismiss" : "Skip"}
  </Button>
}

function AllowAgain({ extension, version }: { extension: InstalledExtension; version: string }) {
  const skip = useSkipVersion(extension.id)
  return <Button variant="ghost" size="sm" aria-label={`Allow ${version} again`} loading={skip.isPending} onClick={() => skip.mutate({ version, skip: false })}>Allow again</Button>
}

/** An installed extension's own update rule, when Haku last looked, and what it skipped, as facts like the release below it. */
export function UpdateRule({ extension }: { extension: InstalledExtension }) {
  const { update } = extension
  const household = useUpdatePolicy()
  const setPolicy = useSetExtensionUpdatePolicy(extension.id)
  const check = useCheckForUpdates()
  const labelId = useId()
  // Official extensions follow the household's rule; community ones and the Owner's own notify (HAK-514, HAK-763).
  const fallback = extension.origin === "official" ? household.data : "notify"
  const last = recent(update)
  const items: { value: UpdatePolicy | "household"; label: string }[] = [
    { value: "household", label: fallback ? `Default (${policyLabels[fallback]})` : "Default" },
    { value: "automatic", label: policyLabels.automatic }, { value: "notify", label: policyLabels.notify }]
  return <SideSection title="Updates" action={
    <Button variant="ghost" size="sm" className="-me-2" loading={check.isPending} onClick={() => check.mutate([extension.id])}>Check now</Button>}>
    <Facts>
      <div className="contents">
        <dt id={labelId} className="text-haku-secondary">Install</dt>
        <dd className="min-w-0">
          <Select<UpdatePolicy | "household"> items={items} value={update.override ?? "household"} disabled={setPolicy.isPending}
            onValueChange={next => { if (next) setPolicy.mutate(next === "household" ? null : next) }}>
            {/* The text lines up with the other facts; the hover shape reaches past it on both sides. */}
            <SelectPrimitive.Trigger aria-labelledby={labelId} className="relative -mx-2 -my-1 flex max-w-[calc(100%+1rem)] cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-left outline-none transition-colors pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:top-1/2 pointer-coarse:after:h-11 pointer-coarse:after:-translate-y-1/2 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-disabled:pointer-events-none data-disabled:opacity-64 data-popup-open:bg-accent">
              <SelectPrimitive.Value className="truncate" />
              <StudioIcon icon={UnfoldMoreIcon} size={16} className="shrink-0 text-haku-secondary" />
            </SelectPrimitive.Trigger>
            <SelectPopup align="start" alignItemWithTrigger={false}>{items.map(item =>
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
          </Select>
        </dd>
      </div>
      <Fact label="Last check"><span role="status">
        {check.isPending ? "Checking…" : update.problem || check.data?.length ? "Failed" : update.checkedAt ? when(update.checkedAt) : "Not yet"}
      </span></Fact>
      {last && <Fact label={last.kind === "rolledBack" ? "Rolled back" : "Updated"}>
        {last.from} → {last.to}<span className="block text-xs text-haku-secondary">{when(last.at)}</span>
      </Fact>}
      {update.skipped.map(version => <Fact key={version} label="Skipped">
        <span className="flex items-center justify-between gap-3">{version}<span className="-my-1.5 -me-2 flex"><AllowAgain extension={extension} version={version} /></span></span>
      </Fact>)}
    </Facts>
    {setPolicy.isError && <Alert variant="error" role="alert" className="mt-3">{problemMessage(setPolicy.error)}</Alert>}
  </SideSection>
}
