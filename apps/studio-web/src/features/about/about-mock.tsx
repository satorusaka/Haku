// Mock only: sample values, three layouts (?layout=a|b|c), three sidebar labels (?nav=1|2|3).
import type { ReactNode } from "react"
import { ArrowUpRight01Icon, BookOpen01Icon, Bug01Icon, Copy01Icon, GithubIcon, InformationCircleIcon, LegalDocument01Icon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { LiveShell } from "@/features/live-shell"
import { Band } from "@/features/overview/band"
import { Wall } from "@/features/setup/wall"
import { useIsOwner } from "@/session/session"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"

const update = () => new URLSearchParams(location.search).has("update")
const facts: [string, string][] = [
  ["Address", "haku.home.arpa"], ["Running since", "19 Dec, 8:14 pm"], ["Built", "18 Dec 2026"],
  ["Database", "PostgreSQL 18"], ["Runs on", "Linux · x86_64"], ["Commit", "f9ebfb8"],
]
const news = ["Guided first-time setup", "Displays page as a grid", "Overview in ruled sections", "Chart widgets"]
const links: [string, string, IconSvgElement][] = [
  ["Documentation", "Set up, back up, update", BookOpen01Icon], ["Report a problem", "Opens a GitHub issue", Bug01Icon],
  ["Source code", "satorusaka/Haku", GithubIcon], ["Licences", "MIT, and what Haku uses", LegalDocument01Icon],
]
const line = "border-haku-divider-subtle"
const dots = "bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px]"

function Status() {
  return <p className="flex items-center gap-2 text-sm text-haku-secondary">
    <span aria-hidden className={cn("size-1.5 rounded-full", update() ? "bg-warning" : "bg-haku-positive")} />{update() ? "0.3.0 is available" : "Up to date"}
  </p>
}
function Actions() {
  return <div className="flex flex-wrap gap-2">
    <Button variant="outline"><StudioIcon icon={Copy01Icon} aria-hidden />Copy details</Button>
    {update() && <Button variant="jade">See what’s new</Button>}
  </div>
}
function Facts({ items = facts, className }: { items?: [string, string][]; className?: string }) {
  return <dl className={cn("grid grid-cols-2 overflow-hidden md:grid-cols-3", className)}>
    {items.map(([label, value]) => <div key={label} className={cn("-mr-px -mb-px min-w-0 border-r border-b px-4 py-4 sm:px-6", line)}>
      <dt className="truncate font-mono text-xs tracking-[0.1em] text-haku-secondary uppercase">{label}</dt>
      <dd className="mt-1.5 truncate text-sm">{value}</dd>
    </div>)}
  </dl>
}
function Links({ className }: { className?: string }) {
  return <ul className={cn("grid overflow-hidden", className)}>
    {links.map(([label, detail, icon]) => <li key={label} className={cn("-mr-px -mb-px border-r border-b", line)}>
      <a href="#" className="group flex h-full items-start gap-3 px-4 py-5 transition-colors hover:bg-haku-raised sm:px-6">
        <StudioIcon icon={icon} strokeWidth={1.5} aria-hidden className="mt-0.5 size-[18px] shrink-0 text-haku-secondary" />
        <span className="min-w-0 flex-1"><span className="block text-sm">{label}</span><span className="mt-0.5 block text-xs text-haku-secondary">{detail}</span></span>
        <StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-4 shrink-0 text-haku-tertiary group-hover:text-foreground" />
      </a></li>)}
  </ul>
}
function News() {
  return <ul className={cn("divide-y divide-haku-divider-subtle")}>
    {news.map(item => <li key={item} className="flex items-center gap-3 px-4 py-3 text-sm sm:px-6"><span aria-hidden className="size-1.5 rounded-full bg-haku-tertiary" />{item}</li>)}
  </ul>
}
function Screen() {
  return <Wall><div className="absolute inset-0 grid place-content-center justify-items-center gap-7 font-haku text-white">
    <img src={mark} alt="" className="size-32" />
    <p className="text-[56px] leading-none font-light">Haku</p>
  </div></Wall>
}
const Rail = ({ children }: { children: ReactNode }) => <div className={cn("flex flex-1 flex-col border-t", line)}>{children}</div>

export default function AboutMock() {
  const owner = useIsOwner()
  const layout = new URLSearchParams(location.search).get("layout") ?? "c"
  const versionBand = <Band title="Version" value="0.2.0" detail={update() ? "0.3.0 is available" : "Up to date"} warn={update()}><p className="px-4 pt-6 pb-2 text-sm font-medium max-md:pt-4 sm:px-6">What’s new</p><News /></Band>
  const rest = <>
    {owner && <Band title="Server"><Facts /></Band>}
    <div className={cn("border-b", line)}><Links className="sm:grid-cols-2 xl:grid-cols-4 lg:[&>li:first-child>a]:ps-10" /></div>
  </>
  return <LiveShell section={"about" as never} title="About Haku">
    <div className="flex min-h-full flex-col">
      {layout === "a" && <>
        <header className="flex flex-wrap items-center gap-4 px-4 pt-4 pb-6 sm:px-6 lg:px-10 lg:pt-7">
          <div className="me-auto"><h1 className="text-2xl leading-8 font-normal">About Haku</h1>
            <p className="mt-1 text-sm text-haku-secondary sm:mt-2">Smart displays you host yourself.</p></div><Actions />
        </header>
        <Rail>{versionBand}{rest}</Rail>
      </>}
      {layout === "b" && <div className="flex flex-1 flex-col lg:min-h-[calc(100dvh-3.5rem)] lg:flex-row">
        <section className={cn("flex flex-col lg:w-[27rem] lg:shrink-0 lg:border-e", line)}>
          <div className="px-4 pt-8 pb-8 sm:px-6 lg:px-10 lg:pt-14">
            <h1 className="text-2xl font-normal">Haku</h1><p className="mt-1 text-sm text-haku-secondary">Smart displays you host yourself.</p>
            <p className="mt-8 mb-3 font-mono text-5xl tabular-nums">0.2.0</p><Status /><div className="mt-6"><Actions /></div>
          </div>
          {owner && <Facts className={cn("border-t md:grid-cols-2 lg:[&_div:nth-child(odd)]:ps-10", line)} />}
          <Links className={cn("mt-auto border-t lg:[&_a]:ps-10", line)} />
        </section>
        <section className={cn("h-72 min-w-0 max-lg:order-first lg:h-auto lg:flex-1 lg:p-10 [&>div]:overflow-visible", dots)}><Screen /></section>
      </div>}
      {layout === "c" && <>
        <section className="grid md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className={cn("flex flex-col px-4 py-8 sm:px-6 md:border-e lg:px-10 lg:py-10", line)}>
            <h1 className="text-2xl font-normal">Haku</h1><p className="mt-1 text-sm text-haku-secondary">Smart displays you host yourself.</p>
            <p className="mt-10 mb-3 font-mono text-5xl tabular-nums md:mt-auto">0.2.0</p><Status /><div className="mt-6"><Actions /></div>
          </div>
          <div className={cn("h-64 min-w-0 max-md:order-first md:h-[26rem] md:p-5 [&>div]:overflow-visible", dots)}><Screen /></div>
        </section>
        <Rail><Band title="What’s new" detail="Version 0.2.0 · 18 Dec" to="#"><News /></Band>{rest}</Rail>
      </>}
    </div>
  </LiveShell>
}

export const aboutIcon = InformationCircleIcon
