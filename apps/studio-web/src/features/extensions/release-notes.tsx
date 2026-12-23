import type { V1ReleaseNote } from "@haku/contracts"
import { compareVersions, isNewerVersion } from "@haku/contracts"
import { ArrowDown01Icon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { useState, type ReactNode } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { useReleases, type ReleaseSummary } from "./data"

export const releaseDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })

/** What an update brings: the target and every release between it and the installed one, newest first. */
export function releasesBetween(releases: ReleaseSummary[], installed: string, target: string) {
  return releases.filter(release => release.version === target
    || (isNewerVersion(release.version, installed) && compareVersions(release.version, target) > 0 && (!release.prerelease || target.includes("-"))))
}

/** Joins consecutive items so they read as one list. */
function noteBlocks(notes: V1ReleaseNote[]) {
  const blocks: { kind: V1ReleaseNote["kind"]; lines: string[] }[] = []
  for (const { kind, text } of notes) {
    const last = blocks.at(-1)
    if (kind === "item" && last?.kind === "item") last.lines.push(text)
    else blocks.push({ kind, lines: [text] })
  }
  return blocks
}

export function ReleaseNotes({ notes, className }: { notes: V1ReleaseNote[]; className?: string }) {
  if (!notes.length) return <p className={cn("text-sm text-haku-secondary", className)}>No release notes</p>
  return <div className={cn("grid max-w-[68ch] gap-2 text-sm leading-5 wrap-anywhere", className)}>
    {noteBlocks(notes).map(({ kind, lines }, index) => kind === "item"
      ? <ul key={index} className="grid gap-1.5">{lines.map((line, item) => <li key={item} className="flex gap-3">
        <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-haku-tertiary" /><span className="min-w-0">{line}</span>
      </li>)}</ul>
      : <p key={index} className={kind === "heading" ? "mt-1 font-medium first:mt-0" : undefined}>{lines[0]}</p>)}
  </div>
}

/** The notes of every version an update brings, above what it changes in the update dialog (HAK-591). */
export function UpdateNotes({ repository, installed, target }: { repository: string; installed: string; target: string }) {
  const releases = useReleases(repository)
  const included = releases.data && releasesBetween(releases.data.items, installed, target)
  return <section aria-label="What’s new">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-sm font-medium">What’s new</h3>
      <a href={`https://github.com/${repository}/releases/tag/v${target}`} target="_blank" rel="noreferrer"
        className="inline-flex items-center gap-1 text-xs text-haku-secondary hover:text-foreground">
        Read on GitHub<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" />
      </a>
    </div>
    {releases.isPending ? <p role="status" className="mt-2 flex items-center gap-2 text-sm text-haku-secondary"><Spinner />Loading release notes…</p>
      : !included ? <p role="status" className="mt-2 text-sm text-haku-secondary">Couldn’t load release notes.</p>
      : !included.length ? <ReleaseNotes notes={[]} className="mt-2" />
      : <ol className="mt-3">{included.map((release, index) => <li key={release.version} className="group relative ps-6 pb-5 last:pb-0">
        <span aria-hidden className="absolute top-4 bottom-0 left-1 w-px bg-haku-divider group-last:hidden" />
        <span aria-hidden className={cn("absolute top-1.5 left-0 size-[9px] rounded-full", index ? "bg-haku-tertiary" : "bg-cta")} />
        <h4 className="mb-1.5 flex items-baseline gap-2"><span className="font-mono text-sm font-medium tabular-nums">{release.version}</span>
          {release.publishedAt && <span className="text-xs text-haku-secondary">{releaseDate.format(new Date(release.publishedAt))}</span>}</h4>
        <ReleaseNotes notes={release.notes} />
      </li>)}</ol>}
  </section>
}

export function GitHubReleaseLink({ repository, version }: { repository: string; version: string }) {
  return <a href={`https://github.com/${repository}/releases/tag/v${version}`} target="_blank" rel="noreferrer"
    className="inline-flex items-center gap-1 text-xs text-haku-secondary hover:text-foreground">
    GitHub<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" />
  </a>
}

const dots = { available: "bg-warning", installed: "bg-haku-positive", other: "bg-haku-tertiary" }

/** One version on the line under its extension or group, with notes that fold away. Goes in a `VersionLine`. */
export function Version({ release, tone = "other", open = true, badge, action }: {
  release: ReleaseSummary; tone?: keyof typeof dots; open?: boolean; badge?: ReactNode; action?: ReactNode
}) {
  const [shown, setShown] = useState(open)
  const [first] = release.notes
  return <li className="group/version relative border-b border-haku-divider-subtle py-4 ps-15 last:border-b-0">
    <span aria-hidden className="absolute top-0 left-[21.5px] h-full w-px bg-haku-divider group-last/version:h-7" />
    <span aria-hidden className={cn("absolute top-[25px] left-[17.5px] size-[9px] rounded-full ring-4 ring-background", dots[tone])} />
    <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1.5">
      <h3 className="shrink-0 font-mono text-sm font-medium tabular-nums">{release.version}</h3>
      {release.publishedAt && <span className="shrink-0 text-xs text-haku-secondary">{releaseDate.format(new Date(release.publishedAt))}</span>}
      {badge}
      {!first ? <span className="text-sm text-haku-secondary">No release notes</span>
        : !shown && <span className="min-w-0 flex-1 truncate text-sm text-haku-secondary max-sm:hidden">{first.text}</span>}
      <span className="ms-auto flex shrink-0 items-center gap-2">
        {action}
        {first ? <Button variant="ghost" size="icon-sm" aria-label={`Release notes of ${release.version}`} aria-expanded={shown} onClick={() => setShown(!shown)}>
          <StudioIcon icon={ArrowDown01Icon} aria-hidden className={cn("transition-transform motion-reduce:transition-none", shown && "rotate-180")} />
        </Button> : <span aria-hidden className="size-8 sm:size-7" />}
      </span>
    </div>
    {shown && first && <ReleaseNotes notes={release.notes} className="mt-2 pb-1" />}
  </li>
}

export const VersionLine = ({ children, label }: { children: ReactNode; label: string }) => <ol aria-label={label} className="pt-1 pb-2">{children}</ol>

/** The versions between the installed one and `target` on a line, or why there are none to show. */
export function VersionsBetween({ repository, installed, target, openCount = 3 }: { repository: string; installed: string; target: string; openCount?: number }) {
  const releases = useReleases(repository)
  if (releases.isPending) return <p role="status" className="flex items-center gap-2 py-5 text-sm text-haku-secondary"><Spinner />Loading release notes…</p>
  const included = releases.data ? releasesBetween(releases.data.items, installed, target) : []
  if (!included.length) return <p role="status" className="py-5 text-sm text-haku-secondary">{releases.isError ? "Couldn’t load release notes." : "No release notes"}</p>
  return <VersionLine label="New versions">{included.map((release, index) => <Version key={release.version} release={release}
    tone={index ? "other" : "available"} open={index < openCount} action={<GitHubReleaseLink repository={repository} version={release.version} />} />)}</VersionLine>
}
