import { ArrowTurnBackwardIcon, Clock01Icon, ReloadIcon, Rocket01Icon, SkipForwardIcon } from "@hugeicons/core-free-icons"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { SettingsRow, SettingsSection, SettingsSelectRow, SettingsSubRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/shell/status-badge"
import {
  useCheckForUpdates, useGitHubAccount, useSetExtensionUpdatePolicy, useSetUpdatePolicy, useSkipVersion, useUpdatePolicy,
  type InstalledExtension, type UpdatePolicy, type UpdateState,
} from "./data"
import { UpdateNowButton } from "./lifecycle"

const policyLabels: Record<UpdatePolicy, string> = { automatic: "Automatically", notify: "Notify me" }

/** Why an update waits for the Owner, as a short note. */
export function waitingNote(waiting: NonNullable<UpdateState["candidate"]>["waiting"]) {
  switch (waiting) {
    case "major": return "A new major version. It can change how the extension works, so it waits for you."
    case "permissions": return "It asks for more access, so it waits for you to allow it."
    case "settings": return "It changes the connection’s settings, so it waits for you."
    case "releaseChanged": return "The release changed on GitHub after Haku first saw it. Check it before you update."
    case "releaseRemoved": return "The release was deleted on GitHub after Haku found it. Nothing changed here."
    case "refused": return "Haku couldn’t switch to it, so the current version keeps running."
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
const dayAndTime = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

/** The installed list's Status column: what Haku will do next about updates, or what it did last. */
export function updateStatus(update: UpdateState, now = Date.now()): { label: string; tone: "neutral" | "positive" | "warning" | "info"; note?: string } {
  const { candidate } = update
  if (candidate?.waiting === "releaseRemoved") return { label: `${candidate.version} withdrawn`, tone: "warning", note: waitingNote(candidate.waiting)! }
  if (candidate?.waiting) return { label: `${candidate.version} waits for you`, tone: "warning", note: waitingNote(candidate.waiting)! }
  if (candidate && candidate.appliesAfter) {
    return { label: `Updates to ${candidate.version}`, tone: "info", note: `Between 3 and 5 AM, from ${dayAndHour(nextQuietWindow(new Date(candidate.appliesAfter)))}` }
  }
  if (candidate) return { label: `Update ${candidate.version}`, tone: "info", note: "Your rule is Notify me." }
  const recent = update.lastEvent && now - Date.parse(update.lastEvent.at) < 7 * 24 * 60 * 60_000 ? update.lastEvent : null
  if (recent?.kind === "rolledBack") return { label: `Rolled back to ${recent.to}`, tone: "warning", note: `${recent.from} broke its connections, so Haku won’t install it again.` }
  if (update.problem) return { label: "Check failed", tone: "warning", note: "Haku tries again on its own." }
  if (!update.checkedAt) return { label: "Not checked yet", tone: "neutral" }
  if (recent?.kind === "updated") return { label: `Updated to ${recent.to}`, tone: "positive", note: `Automatically, ${dayAndTime(recent.at)}` }
  return { label: "Up to date", tone: "positive" }
}

export function UpdateStatus({ extension }: { extension: InstalledExtension }) {
  const status = updateStatus(extension.update)
  return <span className="grid justify-items-start gap-0.5">
    <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
    {status.note && <span className="hidden text-xs text-haku-secondary lg:block">{status.note}</span>}
  </span>
}

/** The Installed tab's household rule and "Check for updates" (HAK-399). */
export function HouseholdUpdates({ installed }: { installed: InstalledExtension[] }) {
  const policy = useUpdatePolicy()
  const setPolicy = useSetUpdatePolicy()
  const check = useCheckForUpdates()
  const failed = check.data?.length ?? 0
  const github = useGitHubAccount()
  // GitHub allows few reads without an account; once checks run out of them, connecting one fixes it (doc 13).
  const limited = installed.some(item => item.update.problem === "GITHUB_RATE_LIMITED") && github.data?.configured && !github.data.account
  return <SettingsSection title="Updates">
    <SettingsSelectRow icon={Rocket01Icon} label="Extension updates" disabled={!policy.data || setPolicy.isPending}
      note="Checked daily. Updates apply between 3 and 5 AM, a day after release. Major versions, more access and new settings wait for you."
      value={policy.data ?? null} placeholder="Loading…"
      items={(["automatic", "notify"] as const).map(value => ({ value, label: policyLabels[value] }))}
      onChange={next => setPolicy.mutate(next)} />
    <SettingsRow icon={ReloadIcon} label="Check for updates"
      note={check.isPending ? "Checking each extension…" : check.isSuccess
        ? failed ? `${failed} ${failed === 1 ? "check" : "checks"} didn’t finish. Haku tries again on its own.` : "Checked just now."
        : lastChecked(installed)}>
      <Button variant="outline" size="sm" loading={check.isPending} onClick={() => check.mutate(installed.map(item => item.id))}>Check now</Button>
    </SettingsRow>
    {limited && <SettingsSubRow label={<>GitHub limits checks without an account, so some were put off.{" "}
      <Link className="text-foreground underline underline-offset-2" to="/extensions?tab=sources">Connect GitHub</Link> to check every extension on time.</>} />}
    {setPolicy.isError && <SettingsSubRow><Alert variant="error" role="alert">{problemMessage(setPolicy.error)}</Alert></SettingsSubRow>}
  </SettingsSection>
}

function lastChecked(installed: InstalledExtension[]) {
  const times = installed.flatMap(item => item.update.checkedAt ? [Date.parse(item.update.checkedAt)] : [])
  return times.length ? `Last checked ${dayAndTime(new Date(Math.max(...times)).toISOString())}` : "Not checked yet. Haku checks within a few minutes of starting."
}

/** An installed extension's updates on its page: its rule, what's waiting, what changed, and skipped versions. */
export function ExtensionUpdates({ extension, onDone }: { extension: InstalledExtension; onDone: (message: string) => void }) {
  const { update } = extension
  const household = useUpdatePolicy()
  const setPolicy = useSetExtensionUpdatePolicy(extension.id)
  const skip = useSkipVersion(extension.id)
  const check = useCheckForUpdates()
  const { candidate } = update
  const householdLabel = household.data ? `Household · ${policyLabels[household.data]}` : "Household rule"
  const error = setPolicy.error ?? skip.error ?? null
  return <SettingsSection title="Updates">
    <SettingsSelectRow icon={Rocket01Icon} label="Updates" disabled={setPolicy.isPending}
      value={update.override ?? "household"}
      items={[{ value: "household", label: householdLabel }, { value: "automatic", label: policyLabels.automatic }, { value: "notify", label: policyLabels.notify }]}
      onChange={next => setPolicy.mutate(next === "household" ? null : next)} />
    {candidate ? <SettingsRow icon={ReloadIcon} label={candidate.waiting === "releaseRemoved" ? `${candidate.version} was withdrawn` : `${candidate.version} is available`}
      note={waitingNote(candidate.waiting) ?? (candidate.appliesAfter
        ? `Updates on its own between 3 and 5 AM, from ${dayAndHour(nextQuietWindow(new Date(candidate.appliesAfter)))}.`
        : "Your rule is Notify me.")}>
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" loading={skip.isPending} onClick={() => skip.mutate({ version: candidate.version, skip: true })}>
          {candidate.waiting === "releaseRemoved" ? "Dismiss" : "Skip"}
        </Button>
        {candidate.waiting !== "releaseRemoved" && <UpdateNowButton extension={extension} onDone={onDone} />}
      </span>
    </SettingsRow> : <SettingsRow icon={ReloadIcon} label={update.problem ? "The last check didn’t finish" : "Up to date"}
      note={check.isPending ? "Checking…" : update.checkedAt ? `Checked ${dayAndTime(update.checkedAt)}` : "Not checked yet"}>
      <Button variant="outline" size="sm" loading={check.isPending} onClick={() => check.mutate([extension.id])}>Check now</Button>
    </SettingsRow>}
    {update.lastEvent && <SettingsRow icon={update.lastEvent.kind === "rolledBack" ? ArrowTurnBackwardIcon : Clock01Icon}
      label={update.lastEvent.kind === "rolledBack" ? `Rolled back from ${update.lastEvent.from}` : `Updated automatically to ${update.lastEvent.to}`}
      note={update.lastEvent.kind === "rolledBack"
        ? `${update.lastEvent.from} broke its connections, so Haku went back to ${update.lastEvent.to}. ${dayAndTime(update.lastEvent.at)}`
        : `From ${update.lastEvent.from}, ${dayAndTime(update.lastEvent.at)}${update.watchUntil ? ". Haku is watching its connections for an hour." : ""}`} />}
    {update.skipped.map(version => <SettingsRow key={version} icon={SkipForwardIcon} label={`Skipping ${version}`}
      note="Haku won’t install it on its own or offer it again.">
      <Button variant="ghost" size="sm" loading={skip.isPending && skip.variables?.version === version}
        onClick={() => skip.mutate({ version, skip: false })}>Allow again</Button>
    </SettingsRow>)}
    {error && <SettingsSubRow><Alert variant="error" role="alert">{problemMessage(error)}</Alert></SettingsSubRow>}
  </SettingsSection>
}
