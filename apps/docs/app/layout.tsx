import { usePathname } from 'fumadocs-core/framework'
import Link from 'fumadocs-core/link'
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { repository, siteName } from './site.ts'
import { editionOf, guideFrom, guideNames, guides, versionAt } from './versions.ts'

/** The guides, in the version that goes with the open page. */
function guideLinks(pathname: string) {
  const version = versionAt(pathname)
  return guideNames.map(guide => ({ text: guides[guide].title, url: guideFrom(editionOf(version), guide).url, current: version?.guide === guide }))
}

/** The guides in the top bar, beside the name. Where they don't fit, they are in the menu. */
export function Guides({ className }: { className: string }) {
  return (
    <nav aria-label="Guides" className={`ms-3 flex gap-1 text-sm ${className}`}>
      {guideLinks(usePathname()).map(({ text, url, current }) => (
        <Link key={text} href={url} aria-current={current ? 'true' : undefined}
          className="rounded-lg px-2.5 py-1.5 whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground aria-[current]:bg-fd-accent aria-[current]:text-fd-foreground">{text}</Link>
      ))}
    </nav>
  )
}

export const baseOptions = (pathname = '/'): BaseLayoutProps => ({
  nav: { title: <><img src="/favicon.svg" alt="" width={24} height={24} /><span className="text-base font-normal">{siteName}</span></> },
  links: guideLinks(pathname).map(({ text, url }) => ({ text, url, type: 'main', on: 'menu', active: 'nested-url' })),
  githubUrl: repository,
})
