import { ArrowRight01Icon, ArrowTurnBackwardIcon, CheckmarkCircle02Icon, PuzzleIcon, ReloadIcon, Rocket01Icon, SkipForwardIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { SettingsRow, SettingsSection, SettingsSelectRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Spinner } from "@/components/ui/spinner"
import { StatusBadge } from "@/shell/status-badge"
import {
  extensionPath, useCheckForUpdates, useGitHubAccount, useInstalledExtensions, useSetExtensionUpdatePolicy, useSetUpdatePolicy,
  useSkipVersion, useUpdatePolicy, type InstalledExtension, type UpdatePolicy, type UpdateState,
} from "./data"
import { UpdateNowButton } from "./lifecycle"

const policyLabels: Record<UpdatePolicy, string> = { automatic: "Automatically", notify: "Notify me" }

type Waiting = NonNullable<UpdateState["candidate"]>["waiting"]

/** Why an update waits for the Owner, in a few words. */
export function waitingNote(waiting: Waiting) {
  switch (waiting) {
    case "major": return "New major version"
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

/** The installed list's Status column. */
export function updateStatus(update: UpdateState): { label: string; tone: "neutral" | "positive" | "warning" | "info" } {
  const { candidate } = update
  if (candidate?.waiting === "releaseRemoved") return { label: `${candidate.version} withdrawn`, tone: "warning" }
  if (candidate?.waiting) return { label: `${candidate.version} waits for you`, tone: "warning" }
  if (candidate) return { label: candidate.appliesAfter ? `Updates to ${candidate.version}` : `Update ${candidate.version}`, tone: "info" }
  const last = recent(update)
  if (last?.kind === "rolledBack") return { label: `Rolled back to ${last.to}`, tone: "warning" }
  if (update.problem) return { label: "Check failed", tone: "warning" }
  if (!update.checkedAt) return { label: "Not checked yet", tone: "neutral" }
  return { label: "Up to date", tone: "positive" }
}

export function UpdateStatus({ extension }: { extension: InstalledExtension }) {
  const status = updateStatus(extension.update)
  return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
}

function lastChecked(installed: InstalledExtension[]) {
  const times = installed.flatMap(item => item.update.checkedAt ? [Date.parse(item.update.checkedAt)] : [])
  return times.length ? `Checked ${when(new Date(Math.max(...times)).toISOString())}` : "Not checked yet"
}

/** One row of the Updates page: the extension, a short line, and its actions. */
function UpdateRow({ extension, detail, children }: { extension: InstalledExtension; detail: ReactNode; children?: ReactNode }) {
  return <li className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b border-haku-divider-subtle py-2.5 last:border-b-0">
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg border border-haku-divider bg-haku-raised text-haku-secondary">
      <StudioIcon icon={PuzzleIcon} className="size-4" />
    </span>
    {/* At least 12rem for the name, so on a phone the actions wrap under it instead of squeezing it. */}
    <span className="min-w-0 flex-1 basis-48">
      <Link to={extensionPath(extension.repository)} className="block truncate hover:underline">{extension.manifest.title}</Link>
      <span className="block truncate text-xs text-haku-secondary">{detail}</span>
    </span>
    {children && <span className="ms-auto flex shrink-0 gap-2">{children}</span>}
  </li>
}

const listLabel = "font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase"
const listClasses = "rounded-xl border border-haku-divider-subtle bg-card px-3.5"

function UpdateList({ label, children }: { label: string; children: ReactNode }) {
  return <section aria-label={label} className="grid gap-2">
    <h2 className={listLabel}>{label}</h2>
    <ul className={listClasses}>{children}</ul>
  </section>
}

/** Recent and Skipped: history, so closed until asked for. */
function CollapsedList({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return <Collapsible render={<section aria-label={label} />} className="grid">
    <h2><CollapsibleTrigger className={`group flex min-h-8 items-center gap-1.5 rounded-sm hover:text-haku-secondary ${listLabel}`}>
      <StudioIcon icon={ArrowRight01Icon} className="size-3.5 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none" aria-hidden />
      {label} · {count}
    </CollapsibleTrigger></h2>
    <CollapsiblePanel><ul className={`mt-2 ${listClasses}`}>{children}</ul></CollapsiblePanel>
  </Collapsible>
}

/** Extensions › Updates (HAK-399): what's available, what changed lately, what's skipped, and the household rule. */
export function UpdatesPage({ query }: { query: ReturnType<typeof useInstalledExtensions> }) {
  const policy = useUpdatePolicy()
  const setPolicy = useSetUpdatePolicy()
  const check = useCheckForUpdates()
  const github = useGitHubAccount()
  if (query.isPending) return <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading updates…</p>
  if (query.isError) return <Alert variant="error" role="alert">{problemMessage(query.error)}</Alert>
  const installed = query.data
  const available = installed.filter(item => item.update.candidate)
  const changes = installed.filter(item => recent(item.update)).sort((a, b) => Date.parse(b.update.lastEvent!.at) - Date.parse(a.update.lastEvent!.at))
  const skipped = installed.flatMap(item => item.update.skipped.map(version => ({ item, version })))
  const failed = check.data?.length ?? 0
  const limited = installed.some(item => item.update.problem === "GITHUB_RATE_LIMITED") && github.data?.configured && !github.data.account
  return <div className="grid max-w-3xl gap-8">
    <div className="flex flex-wrap items-center gap-3">
      <p role="status" className="me-auto text-sm text-haku-secondary">
        {check.isPending ? "Checking…" : check.isSuccess && !failed ? "Checked just now" : failed ? `${failed} ${failed === 1 ? "check" : "checks"} didn’t finish` : lastChecked(installed)}
        {limited && <> · <Link className="text-foreground underline underline-offset-2" to="/extensions/sources">Connect GitHub</Link> to check on time</>}
      </p>
      <Button variant="outline" loading={check.isPending} disabled={!installed.length} onClick={() => check.mutate(installed.map(item => item.id))}>
        <StudioIcon icon={ReloadIcon} />Check now
      </Button>
    </div>

    {!installed.length ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="No extensions installed"
      action={<Button variant="jade" render={<Link to="/extensions" />}>Discover extensions</Button>} />
      : available.length ? <UpdateList label="Available">
        {available.map(item => <AvailableRow key={item.id} extension={item} />)}
      </UpdateList>
      : <EmptyState icon={<StudioIcon icon={CheckmarkCircle02Icon} />} title="Everything’s up to date" />}

    {(changes.length > 0 || skipped.length > 0) && <div className="-my-3 grid gap-1">
    {changes.length > 0 && <CollapsedList label="Recent" count={changes.length}>
      {changes.map(item => {
        const event = item.update.lastEvent!
        return <UpdateRow key={item.id} extension={item} detail={event.kind === "rolledBack"
          ? `Rolled back from ${event.from} to ${event.to} · ${when(event.at)}`
          : `Updated from ${event.from} to ${event.to} · ${when(event.at)}`} />
      })}
    </CollapsedList>}
    {skipped.length > 0 && <CollapsedList label="Skipped" count={skipped.length}>
      {skipped.map(({ item, version }) => <SkippedRow key={item.id + version} extension={item} version={version} />)}
    </CollapsedList>}
    </div>}

    <SettingsSection title="Settings">
      <SettingsSelectRow icon={Rocket01Icon} label="Install updates" disabled={!policy.data || setPolicy.isPending}
        note="Between 3 and 5 AM. Major versions and new access always wait."
        value={policy.data ?? null} placeholder="Loading…"
        items={(["automatic", "notify"] as const).map(value => ({ value, label: policyLabels[value] }))}
        onChange={next => setPolicy.mutate(next)} />
    </SettingsSection>
    {setPolicy.isError && <Alert variant="error" role="alert">{problemMessage(setPolicy.error)}</Alert>}
  </div>
}

function AvailableRow({ extension }: { extension: InstalledExtension }) {
  const candidate = extension.update.candidate!
  const skip = useSkipVersion(extension.id)
  const removed = candidate.waiting === "releaseRemoved"
  const detail = [`${extension.activeVersion} → ${candidate.version}`,
    waitingNote(candidate.waiting) ?? (candidate.appliesAfter ? `Installs ${dayAndHour(nextQuietWindow(new Date(candidate.appliesAfter)))}` : null)]
  return <UpdateRow extension={extension} detail={detail.filter(Boolean).join(" · ")}>
    <Button variant="ghost" size="sm" loading={skip.isPending} onClick={() => skip.mutate({ version: candidate.version, skip: true })}>
      {removed ? "Dismiss" : "Skip"}
    </Button>
    {!removed && <UpdateNowButton extension={extension} onDone={() => undefined} />}
  </UpdateRow>
}

function SkippedRow({ extension, version }: { extension: InstalledExtension; version: string }) {
  const skip = useSkipVersion(extension.id)
  return <UpdateRow extension={extension} detail={`${version} skipped`}>
    <Button variant="ghost" size="sm" loading={skip.isPending} onClick={() => skip.mutate({ version, skip: false })}>Allow again</Button>
  </UpdateRow>
}

/** An installed extension's updates on its page: its own rule, the waiting update, and skipped versions. */
export function ExtensionUpdates({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const { update } = extension
  const household = useUpdatePolicy()
  const setPolicy = useSetExtensionUpdatePolicy(extension.id)
  const skip = useSkipVersion(extension.id)
  const check = useCheckForUpdates()
  const { candidate } = update
  const householdLabel = household.data ? `Default (${policyLabels[household.data]})` : "Default"
  const error = setPolicy.error ?? skip.error ?? null
  const last = recent(update)
  return <SettingsSection title="Updates">
    <SettingsSelectRow icon={Rocket01Icon} label="Install updates" disabled={setPolicy.isPending}
      value={update.override ?? "household"}
      items={[{ value: "household", label: householdLabel }, { value: "automatic", label: policyLabels.automatic }, { value: "notify", label: policyLabels.notify }]}
      onChange={next => setPolicy.mutate(next === "household" ? null : next)} />
    {candidate ? <SettingsRow icon={ReloadIcon} label={`${candidate.version} available`}
      note={waitingNote(candidate.waiting) ?? (candidate.appliesAfter ? `Installs ${dayAndHour(nextQuietWindow(new Date(candidate.appliesAfter)))}` : undefined)}>
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" loading={skip.isPending} onClick={() => skip.mutate({ version: candidate.version, skip: true })}>
          {candidate.waiting === "releaseRemoved" ? "Dismiss" : "Skip"}
        </Button>
        {candidate.waiting !== "releaseRemoved" && <UpdateNowButton extension={extension} onDone={onDone} />}
      </span>
    </SettingsRow> : <SettingsRow icon={ReloadIcon} label={update.problem ? "Check failed" : "Up to date"}
      note={check.isPending ? "Checking…" : update.checkedAt ? `Checked ${when(update.checkedAt)}` : "Not checked yet"}>
      <Button variant="outline" size="sm" loading={check.isPending} onClick={() => check.mutate([extension.id])}>Check now</Button>
    </SettingsRow>}
    {last && <SettingsRow icon={last.kind === "rolledBack" ? ArrowTurnBackwardIcon : CheckmarkCircle02Icon}
      label={last.kind === "rolledBack" ? `Rolled back from ${last.from}` : `Updated from ${last.from}`} note={when(last.at)} />}
    {update.skipped.map(version => <SettingsRow key={version} icon={SkipForwardIcon} label={`${version} skipped`}>
      <Button variant="ghost" size="sm" loading={skip.isPending && skip.variables?.version === version}
        onClick={() => skip.mutate({ version, skip: false })}>Allow again</Button>
    </SettingsRow>)}
    {error && <div className="p-3"><Alert variant="error" role="alert">{problemMessage(error)}</Alert></div>}
  </SettingsSection>
}
