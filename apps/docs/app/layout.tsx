import { usePathname } from 'fumadocs-core/framework'
import Link from 'fumadocs-core/link'
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { ArrowOut } from './icons.tsx'
import { repository, siteName, website } from './site.ts'
import { editionOf, guideFrom, guideNames, guides, versionAt } from './versions.ts'

/** The guides, in the version that goes with the open page. */
function guideLinks(pathname: string) {
  const version = versionAt(pathname)
  return guideNames.map(guide => ({ text: guides[guide].title, url: guideFrom(editionOf(version), guide).url, current: version?.guide === guide }))
}

/** The guides and the website in the top bar, beside the name. Where they don't fit, they are in the menu. */
export function Guides({ className }: { className: string }) {
  return (
    <nav aria-label="Guides" className={`ms-3 flex shrink-0 gap-1 text-sm ${className}`}>
      {guideLinks(usePathname()).map(({ text, url, current }) => (
        <Link key={text} href={url} aria-current={current ? 'true' : undefined}
          className="rounded-lg px-2.5 py-1.5 whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground aria-[current]:bg-fd-accent aria-[current]:text-fd-foreground">{text}</Link>
      ))}
      <a href={website} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground">Website<ArrowOut className="size-3.5" /></a>
    </nav>
  )
}

export const baseOptions = (pathname = '/'): BaseLayoutProps => ({
  nav: { title: <><img src="/favicon.svg" alt="" width={24} height={24} /><span className="text-base font-normal">{siteName}</span></> },
  links: [
    ...guideLinks(pathname).map(({ text, url }) => ({ text, url, type: 'main', on: 'menu', active: 'nested-url' }) as const),
    { text: 'Website', url: website, type: 'main', on: 'menu', external: true },
  ],
  githubUrl: repository,
})
