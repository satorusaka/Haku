import type { V1ReleaseNote } from "@haku/contracts"
import { compareVersions, isNewerVersion } from "@haku/contracts"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { useReleases, type ReleaseSummary } from "./data"

const releaseDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" })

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
