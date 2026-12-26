import Link from 'fumadocs-core/link'
import { Banner } from 'fumadocs-ui/components/banner'
import { Popover, PopoverContent, PopoverTrigger } from 'fumadocs-ui/components/ui/popover'
import { useState } from 'react'
import { defaultVersion, guides, type Version } from './versions.ts'

/** A version of the guide, and where the open page is in it. */
export type VersionLink = { version: Version; url: string }

const label = ({ guide, name, tag }: Version) => tag ? `${guides[guide].product} ${name}` : 'Next'
const detail = ({ isDefault, tag }: Version) => isDefault ? 'Latest' : tag ? undefined : 'Not released yet'

const chevrons = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-3.5 text-fd-muted-foreground"><path d="m7 15 5 5 5-5M7 9l5-5 5 5" /></svg>

/** Above the sidebar. It keeps the reader on the same page where the other version has it. */
export function VersionMenu({ current, links }: { current: Version; links: VersionLink[] }) {
  const [open, setOpen] = useState(false)
  if (links.length < 2) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={`Version: ${label(current)}`}
        className="flex h-9 w-full items-center gap-2 rounded-lg border px-2.5 text-sm transition-colors hover:bg-fd-accent">
        <span className="flex-1 text-start">{label(current)}</span>
        {chevrons}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-60 flex-col bg-fd-popover p-1">
        {links.map(({ version, url }) => (
          <Link key={version.name} href={url} onClick={() => setOpen(false)} aria-current={version.name === current.name ? 'true' : undefined}
            className="flex items-center justify-between gap-4 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-fd-accent aria-[current]:bg-fd-accent">
            {label(version)}
            <span className="text-xs text-fd-muted-foreground">{detail(version)}</span>
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  )
}

/** Says so on pages that aren't about the newest release. */
export function VersionBanner({ current, links }: { current: Version; links: VersionLink[] }) {
  if (current.isDefault && current.tag) return null
  const latest = defaultVersion(current.guide)
  const link = links.find(({ version }) => version.isDefault)
  return (
    <Banner height="2.25rem" className="gap-2.5 border-b bg-shell text-xs font-normal whitespace-nowrap text-fd-muted-foreground sm:text-[0.8125rem]">
      <span className="eyebrow rounded-[0.3125rem] border px-1.5 text-[0.6875rem] max-[22rem]:hidden">{current.name}</span>
      {current.isDefault ? 'These pages can be ahead of the version you run.' : current.tag ? 'An older version.' : 'Not released yet.'}
      {!current.isDefault && link && <Link href={link.url} className="underline underline-offset-2 hover:text-fd-foreground">Read {label(latest)}</Link>}
    </Banner>
  )
}
