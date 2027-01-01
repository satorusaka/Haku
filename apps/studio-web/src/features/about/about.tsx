import { describeBrowser, type V1About, type V1AboutReleases } from "@haku/contracts"
import { ArrowUpRight01Icon, BookOpen01Icon, Bug01Icon, Copy01Icon, Download01Icon, GithubIcon, LegalDocument01Icon, SourceCodeIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { useEffect, useState, type ReactNode } from "react"
import { logsUrl } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState } from "@/api/queries"
import { dotted } from "@/components/haku/dotted"
import { copyText } from "@/components/haku/copy-field"
import { HttpsGuide } from "@/components/haku/https-guide"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Loading } from "@/components/haku/loading"
import { NotesSkeleton, ServerSkeleton, VersionSkeleton } from "@/features/skeletons/about"
import { Band } from "@/features/overview/band"
import { Wall } from "@/features/setup/wall"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"
import { useAbout, useReleases } from "./data"

const repository = "https://github.com/satorusaka/Haku"
/** The bug report form, with what Studio knows filled in. The names are the field ids in `.github/ISSUE_TEMPLATE/bug.yml`. */
function problemReport(about?: V1About) {
  const { browser, os } = describeBrowser(navigator.userAgent, navigator.maxTouchPoints > 1)
  const form = new URLSearchParams({ template: "bug.yml", device: `Studio in ${browser} on ${os}` })
  if (about) form.set("version", about.version)
  if (about?.server) form.set("server", lines(publicFacts(about.server)))
  return `${repository}/issues/new?${form}`
}
const links = (about?: V1About): { label: string; detail: string; icon: IconSvgElement; href: string }[] => [
  { label: "Documentation", detail: "Set up, back up, update", icon: BookOpen01Icon, href: "https://docs.hakudisplay.dev/docs/use" },
  { label: "Report a problem", detail: "Opens a GitHub issue", icon: Bug01Icon, href: problemReport(about) },
  { label: "Source code", detail: "satorusaka/Haku", icon: GithubIcon, href: repository },
  { label: "Licences", detail: "MIT, artwork and fonts", icon: LegalDocument01Icon, href: `${repository}/blob/main/THIRD_PARTY_NOTICES.md` },
  // The build writes this list, so it is on the server and not in the repository.
  { label: "Library licences", detail: "Code built into Haku", icon: SourceCodeIcon, href: `${import.meta.env.BASE_URL}LIBRARY_LICENSES.md` },
]
const newTab = { target: "_blank", rel: "noreferrer" }
const line = "border-haku-divider-subtle"

const day = (at: string, year = false) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: year ? "numeric" : undefined }).format(new Date(at))
const moment = (at: string) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(at))

/** What the server says about itself, leaving out what its image was built without. */
function serverFacts(server: NonNullable<V1About["server"]>) {
  return [
    ["Address", server.address], ["Running since", moment(server.startedAt)], ["Built", server.builtAt && day(server.builtAt, true)],
    ["Database", server.database], ["Runs on", server.platform], ["Commit", server.commit?.slice(0, 7)],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]))
}

/** For a public bug report, so without the server's address. */
const publicFacts = (server: NonNullable<V1About["server"]>) => serverFacts(server).filter(([label]) => label !== "Address")
const lines = (facts: string[][]) => facts.map(([label, value]) => `${label}: ${value}`).join("\n")
function details(about: V1About) {
  return lines([["Haku", about.version], ...(about.server ? publicFacts(about.server) : [])])
}

/** About Haku: its version over a screen, then what's new, this server, and where to read more. */
export default function About() {
  const about = useAbout()
  const releases = useReleases()
  const auth = useAuthState()
  const version = about.data?.version.replace(/^v(?=\d)/, "")
  return <>
    <section aria-label="Version" className={cn("grid border-b md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)]", line)}>
      <div className={cn("flex min-w-0 flex-col px-4 py-8 sm:px-6 md:border-e lg:px-10 lg:py-10", line)}>
        <h1 className="text-2xl leading-8 font-normal">Haku</h1>
        <p className="mt-1 text-sm text-haku-secondary">Smart displays you host yourself.</p>
        {about.isPending ? <div className="mt-10 mb-3 md:mt-auto"><VersionSkeleton /></div>
          : <p className={cn("mt-10 mb-3 min-h-12 font-mono leading-none tabular-nums break-all md:mt-auto", (version?.length ?? 0) > 11 ? "text-3xl" : "text-5xl")}>{version}</p>}
        <ReleaseStatus releases={releases.data} failed={releases.isError} />
        <div className="mt-6 flex flex-wrap gap-2">
          <CopyDetails about={about.data} />
          {about.data?.server && <Button variant="outline" render={<a href={logsUrl()} download />}><StudioIcon icon={Download01Icon} aria-hidden />Download logs</Button>}
          {releases.data?.status === "available" && releases.data.latest &&
            <Button variant="jade" render={<a href={releases.data.latest.url} {...newTab} />}>See what’s new<StudioIcon icon={ArrowUpRight01Icon} aria-hidden /></Button>}
        </div>
      </div>
      <div aria-hidden className={cn("h-64 min-w-0 max-md:order-first md:h-[26rem] md:p-5 [&>div]:overflow-visible", dotted)}>
        <Wall><div className="absolute inset-0 grid place-content-center justify-items-center gap-7 font-haku text-white">
          <img src={mark} alt="" className="size-32" />
          <p className="text-[56px] leading-none font-light">Haku</p>
        </div></Wall>
      </div>
    </section>
    {about.isError && <div className={cn("border-b p-4 sm:px-6 lg:px-10", line)}><Alert variant="error">{problemMessage(about.error)}</Alert></div>}
    <News releases={releases.data} pending={releases.isPending} />
    {about.isPending && <Loading label="server"><ServerSkeleton /></Loading>}
    {about.data?.server && <Band title="Server"><Facts facts={serverFacts(about.data.server)} connection={auth.data?.encrypted === false && <>Not encrypted. <HttpsGuide /></>} /></Band>}
    <nav aria-label="More about Haku" className={cn("border-b", line)}>
      <ul className="grid overflow-hidden sm:grid-cols-2 xl:grid-cols-5 sm:max-xl:[&>li:last-child]:col-span-2 xl:[&>li:first-child>a]:ps-10">
        {links(about.data).map(link => <li key={link.label} className={cn("-mr-px -mb-px border-r border-b", line)}>
          <a href={link.href} {...newTab} className="group flex h-full items-start gap-3 px-4 py-5 outline-none transition-colors hover:bg-haku-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-6">
            <StudioIcon icon={link.icon} strokeWidth={1.5} aria-hidden className="mt-0.5 size-[18px] shrink-0 text-haku-secondary" />
            <span className="min-w-0 flex-1"><span className="block text-sm">{link.label}</span><span className="mt-0.5 block text-xs text-haku-secondary">{link.detail}</span></span>
            <StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-4 shrink-0 text-haku-tertiary transition-colors group-hover:text-foreground" />
          </a>
        </li>)}
      </ul>
    </nav>
  </>
}

function ReleaseStatus({ releases, failed }: { releases?: V1AboutReleases; failed: boolean }) {
  const status = failed ? "unknown" : releases?.status
  const text = status && {
    current: "Up to date", available: `${releases?.latest?.version} is available`, source: "Built from source", unknown: "Couldn’t check for updates",
  }[status]
  return <p role="status" className="flex min-h-5 items-center gap-2 text-sm text-haku-secondary">
    {text && <><span aria-hidden className={cn("size-1.5 rounded-full", status === "current" ? "bg-haku-positive" : status === "available" ? "bg-warning" : "bg-haku-tertiary")} />{text}</>}
  </p>
}

function CopyDetails({ about }: { about?: V1About }) {
  const [result, setResult] = useState<"copied" | "failed">()
  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(() => setResult(undefined), 2000)
    return () => window.clearTimeout(timer)
  }, [result])
  return <>
    <Button variant="outline" disabled={!about} onClick={() => {
      void copyText(details(about!)).then(ok => setResult(ok ? "copied" : "failed"))
    }}>
      <StudioIcon icon={result === "copied" ? Tick02Icon : Copy01Icon} aria-hidden />{result === "copied" ? "Copied" : result === "failed" ? "Couldn’t copy" : "Copy details"}
    </Button>
    <span role="status" className="sr-only">{result === "copied" ? "Details copied." : result === "failed" ? "Couldn’t copy the details." : ""}</span>
  </>
}

/** The notes of the release this server runs, or of the newest one when it was built from source. */
function News({ releases, pending }: { releases?: V1AboutReleases; pending: boolean }) {
  const release = releases?.running ?? releases?.latest
  const row = "flex min-h-11 items-center gap-3 px-4 py-3 text-sm sm:px-6"
  if (pending) return <Band title="What’s new" loading="detail"><Loading label="release notes"><NotesSkeleton /></Loading></Band>
  if (!release) return null
  return <Band title={releases?.running ? "What’s new" : "Latest release"}
    detail={[`Version ${release.version}`, release.publishedAt && day(release.publishedAt)].filter(Boolean).join(" · ")}>
    <ul className="flex h-full flex-col divide-y divide-haku-divider-subtle max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle">
      {release.notes.map((note, index) => <li key={index} className={row}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-haku-tertiary" />{note}</li>)}
      <li className="flex-1"><a href={release.url} {...newTab} className={cn(row, "group h-full text-haku-secondary outline-none transition-colors hover:bg-haku-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}>
        {release.moreNotes ? `${release.moreNotes} more in the release notes` : "Release notes"}<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="ms-auto size-4 text-haku-tertiary group-hover:text-foreground" />
      </a></li>
    </ul>
  </Band>
}

function Facts({ facts, connection }: { facts: [string, string][]; connection: ReactNode }) {
  return <dl className="grid grid-cols-2 overflow-hidden max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle xl:grid-cols-3">
    {facts.map(([label, value]) => <div key={label} className={cn("-mr-px -mb-px min-w-0 border-r border-b px-4 py-4 sm:px-6", line)}>
      <dt className="truncate font-mono text-xs tracking-[0.1em] text-haku-secondary uppercase">{label}</dt>
      <dd className="mt-1.5 text-sm wrap-anywhere md:truncate" title={value}>{value}</dd>
    </div>)}
    {connection && <div className={cn("-mr-px -mb-px min-w-0 border-r border-b px-4 py-4 sm:px-6", line)}>
      <dt className="truncate font-mono text-xs tracking-[0.1em] text-haku-secondary uppercase">Connection</dt>
      <dd className="mt-1.5 text-sm">{connection}</dd>
    </div>}
  </dl>
}
