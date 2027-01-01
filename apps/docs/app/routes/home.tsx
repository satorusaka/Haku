import Link from 'fumadocs-core/link'
import type { Node } from 'fumadocs-core/page-tree'
import { useSearchContext } from 'fumadocs-ui/contexts/search'
import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { useState, type ReactNode } from 'react'
import { ArrowRight, Calendar, Check, Cloud, Copy, Feed, Search } from '../icons.tsx'
import { baseOptions, Guides } from '../layout.tsx'
import { repository, website } from '../site.ts'
import { sourceOf } from '../source.ts'
import { editionOf, guides } from '../versions.ts'
import type { Route } from './+types/home'

const title = 'Haku documentation'
const description = 'Set up and use Haku, connect your services, and build extensions.'

export const meta = () => [
  { title },
  { name: 'description', content: description },
  { property: 'og:title', content: title },
  { property: 'og:description', content: description },
  { property: 'og:image', content: `${website}/share/home.jpg` },
  { name: 'twitter:card', content: 'summary_large_image' },
]

type Group = { name: string; pages: { name: string; url: string }[] }

/** The groups of the newest user guide's sidebar, so the lists here never name a page it doesn't have. */
export function loader() {
  const groups: Group[] = []
  const nodes = sourceOf(editionOf()).getPageTree().children
    .flatMap((node): Node[] => node.type === 'folder' && node.name === guides.use.title ? node.children : [])
  for (const node of nodes) {
    if (node.type === 'separator') groups.push({ name: String(node.name), pages: [] })
    else if (node.type === 'page') groups.at(-1)?.pages.push({ name: String(node.name), url: node.url })
  }
  // Integrations have their own section.
  return { groups: groups.filter(({ name }) => name !== 'Integrations') }
}

const integrations: [name: string, page: string, picture?: typeof Cloud][] = [
  ['Home Assistant', 'home-assistant'], ['Weather', 'weather', Cloud], ['Calendar', 'calendar', Calendar], ['Immich', 'immich'],
  ['Feeds', 'feeds', Feed], ['Todoist', 'todoist'], ['Music Assistant', 'music-assistant'], ['Plex', 'plex'],
  ['Jellyfin', 'jellyfin'], ['Emby', 'emby'], ['Seerr', 'seerr'], ['AniList', 'anilist'],
  ['Synology', 'synology'], ['Beszel', 'beszel'], ['Uptime Kuma', 'uptime-kuma'], ['Arcane', 'arcane'],
  // qui's logo is white, so it needs something dark behind it.
  ['AdGuard Home', 'adguard-home'], ['qui', 'qui'],
]

// The gauges in the guide to charts, which also has this picture.
const code = `const sensor = input('sensor', 'sensor.number.v1')
const reading = sensor.field('value')

export default widget('demo.humidity', '1.0.0',
  'Humidity', [sensor], {
    '2x2': stack(
      { axis: 'vertical', align: 'stretch' },
      caption('Humidity'),
      gauge(reading, { in: [0, 100], style: 'arc',
        center: { digits: 0 } })),`

const commands = ['curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml', 'docker compose up -d --wait']

const wide = 'mx-auto w-full max-w-[75rem] px-4 md:px-10'
const heading = 'text-2xl font-medium tracking-[-0.03em] md:text-[2rem] md:leading-tight'
const more = 'inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground'

/** Both themes' pictures are on the page. Lazy loading keeps the hidden one from downloading. */
function Themed({ src, className = '', ...picture }: { src: string; alt: string; width: number; height: number; className?: string }) {
  return <>
    <img src={`${src}-dark.webp`} {...picture} loading="lazy" className={`hidden dark:block ${className}`} />
    <img src={`${src}-light.webp`} {...picture} loading="lazy" className={`dark:hidden ${className}`} />
  </>
}

function SearchField() {
  const { setOpenSearch, hotKey } = useSearchContext()
  return (
    <button type="button" onClick={() => setOpenSearch(true)}
      className="mt-8 flex h-13 w-full max-w-xl cursor-pointer items-center gap-3 squircle-[1rem] border border-fd-foreground/15 bg-fd-background/75 px-4 text-start text-base text-fd-muted-foreground transition-colors hover:border-fd-foreground/30">
      <Search className="size-5" />
      <span className="flex-1">Search the docs</span>
      <span className="flex gap-1 max-sm:hidden">
        {hotKey.map(({ display }, index) => <kbd key={index} className="rounded-md border px-1.5 font-mono text-xs leading-5">{display}</kbd>)}
      </span>
    </button>
  )
}

function Install() {
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(commands.join('\n')).then(() => {
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }, () => {})
  return (
    <div className="border-y bg-fd-background">
      <div className={`${wide} flex items-center gap-x-6 gap-y-3 py-4 max-lg:flex-wrap`}>
        <pre tabIndex={0} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] font-mono text-[0.8125rem] leading-6">
          {commands.map(command => <code key={command} className="block"><span className="text-tertiary select-none">$ </span>{command}</code>)}
        </pre>
        <button type="button" onClick={copy} aria-label={copied ? 'Copied' : 'Copy both commands'}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground">
          {copied ? <Check className="size-4.5" /> : <Copy className="size-4.5" />}
        </button>
        <Link href="/docs/use/install" className={`${more} max-lg:w-full`}>All install steps <ArrowRight /></Link>
      </div>
    </div>
  )
}

function Guide({ name, text, href, links, children }: { name: string; text: string; href: string; links: [string, string][]; children: ReactNode }) {
  return (
    <article className="flex min-w-0 flex-col overflow-hidden squircle-[1.75rem] border bg-fd-muted/60 dark:bg-[#101114]">
      <div className="h-80 overflow-hidden border-b sm:h-88">{children}</div>
      <div className="flex flex-1 flex-col p-6 md:p-7">
        <h2 className="text-xl font-medium tracking-[-0.02em]"><Link href={href} className="hover:underline hover:underline-offset-4">{name}</Link></h2>
        <p className="mt-1.5 text-fd-muted-foreground">{text}</p>
        <ul className="mt-5 flex flex-wrap gap-2">
          {links.map(([label, url]) => <li key={url}><Link href={url} className="flex h-9 items-center rounded-[0.625rem] border px-3 text-sm transition-colors hover:bg-fd-accent">{label}</Link></li>)}
        </ul>
      </div>
    </article>
  )
}

const coloured = (text: string) => text.split(/('[^']*'|\b(?:const|export|default|true)\b)/).map((part, index) => index % 2
  ? <span key={index} className={part.startsWith("'") ? 'text-[#00755a] dark:text-[#6fe4bf]' : 'text-tertiary'}>{part}</span> : part)

export default function Home({ loaderData }: Route.ComponentProps) {
  const options = baseOptions()
  return (
    <HomeLayout {...options} nav={{ ...options.nav, transparentMode: 'top', children: <Guides className="max-lg:hidden" /> }} className="[--fd-layout-width:100%]">
      <div className="home-light -mt-14 pt-14">
        <div className="flex flex-col items-center px-4 pt-16 pb-16 text-center md:pt-24 md:pb-24">
          <h1 className="text-[2.5rem] leading-[1.05] font-medium tracking-[-0.042em] text-balance md:text-6xl">{title}</h1>
          <SearchField />
          <p className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm *:py-1 *:text-fd-foreground/75 *:transition-colors *:hover:text-fd-foreground">
            <Link href="/docs/use/install">Install</Link>
            <Link href="/docs/use/add-a-display">Add a display</Link>
            <Link href="/docs/use/widgets" className="max-sm:hidden">Widgets</Link>
            <Link href="/docs/use/integrations/home-assistant">Home Assistant</Link>
            <Link href="/docs/use/update">Update</Link>
          </p>
        </div>
      </div>
      <Install />
      <div className={`${wide} grid gap-4 py-12 md:py-16 lg:grid-cols-2`}>
        <Guide name={guides.use.title} text="Install it, design pages and add your screens." href="/docs/use"
          links={[['First setup', '/docs/use/first-setup'], ['Studio', '/docs/use/studio'], ['Displays', '/docs/use/add-a-display'], ['Integrations', '/docs/use/add-an-integration']]}>
          <div className="home-light-soft h-full ps-8 pt-8 sm:ps-12 sm:pt-12">
            <div className="w-180 rounded-[1.375rem] bg-linear-to-b from-[#2a2c31] to-[#141518] p-2 shadow-2xl shadow-black/40">
              <Themed src="/home/display" width={1600} height={953} alt="A Haku display with a clock, the weather, music, climate and lights" className="w-full rounded-[0.875rem]" />
            </div>
          </div>
        </Guide>
        <Guide name={guides.extend.title} text="Write widgets and integrations in TypeScript." href="/docs/extend"
          links={[['Make an extension', '/docs/extend/make-an-extension'], ['Widgets', '/docs/extend/widgets'], ['Modules', '/docs/extend/modules'], ['Reference', '/docs/extend/reference/widgets']]}>
          <div className="flex h-full flex-col">
            <pre className="min-h-0 flex-1 overflow-hidden mask-r-from-85% mask-b-from-80% px-6 pt-5 font-mono text-xs leading-[1.125rem] md:px-7"><code>{coloured(code)}</code></pre>
            <Themed src="/examples/gauges" width={584} height={200} alt="The humidity widget as a round gauge and as a row of ticks" className="mx-auto mb-2 h-auto w-full max-w-md shrink-0 px-2" />
          </div>
        </Guide>
      </div>
      <section className="border-t">
        <div className={`${wide} py-12 md:py-16`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 className={heading}>Integrations</h2>
            <Link href="/docs/use/integrations" className={more}>All integrations <ArrowRight /></Link>
          </div>
          <ul className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {integrations.map(([name, page, Picture]) => (
              <li key={page}>
                <Link href={`/docs/use/integrations/${page}`} className="flex h-14 items-center gap-2.5 squircle-[1rem] border px-3 sm:gap-3 sm:px-3.5 text-sm font-medium transition-colors hover:bg-fd-accent">
                  {Picture ? <Picture className="size-6 shrink-0" /> : <img src={`/home/logos/${page}.webp`} alt="" width={24} height={24} loading="lazy" className={`shrink-0 ${page === 'qui' ? 'rounded-md bg-[#18191c] p-0.5' : ''}`} />}
                  <span className="truncate">{name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="border-t">
        <div className={`${wide} py-12 md:py-16`}>
          <h2 className={heading}>Guides</h2>
          <div className="mt-7 grid grid-cols-2 gap-x-6 gap-y-9 lg:grid-cols-4">
            {loaderData.groups.map(({ name, pages }) => (
              <div key={name}>
                <h3 className="eyebrow">{name}</h3>
                <ul className="mt-3">
                  {pages.map(page => <li key={page.url}><Link href={page.url} className="block py-1.5 text-[0.9375rem] text-fd-foreground/85 transition-colors hover:text-fd-foreground hover:underline hover:underline-offset-4">{page.name}</Link></li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>
      <footer className="border-t">
        <div className={`${wide} flex flex-wrap items-center gap-x-6 gap-y-3 py-8 text-sm text-fd-muted-foreground [&_a]:transition-colors [&_a]:hover:text-fd-foreground`}>
          <a href={website} className="flex items-center gap-2.5 text-base text-fd-foreground"><img src="/favicon.svg" alt="" width={24} height={24} />Haku</a>
          <a href={`${website}/widgets`}>Widgets</a>
          <a href={`${website}/extensions`}>Extensions</a>
          <a href={`${website}/changelog`}>Changelog</a>
          <a href={repository}>GitHub</a>
          <span className="sm:ms-auto">MIT license</span>
        </div>
      </footer>
    </HomeLayout>
  )
}
