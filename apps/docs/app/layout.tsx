import { usePathname } from 'fumadocs-core/framework'
import Link from 'fumadocs-core/link'
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { docsRoute, repository, siteName } from './site.ts'

const guides = [
  { text: 'Use Haku', url: `${docsRoute}/use` },
  { text: 'Build extensions', url: `${docsRoute}/extend` },
]

/** The guides in the top bar, beside the name. Where they don't fit, they are in the menu. */
export function Guides({ className }: { className: string }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Guides" className={`ms-3 flex gap-1 text-sm ${className}`}>
      {guides.map(({ text, url }) => {
        const current = pathname === url || pathname.startsWith(`${url}/`)
        return (
          <Link key={url} href={url} aria-current={current ? 'true' : undefined}
            className="rounded-lg px-2.5 py-1.5 whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground aria-[current]:bg-fd-accent aria-[current]:text-fd-foreground">{text}</Link>
        )
      })}
    </nav>
  )
}

export const baseOptions = (): BaseLayoutProps => ({
  nav: { title: <><img src="/favicon.svg" alt="" width={24} height={24} /><span className="text-base font-normal">{siteName}</span></> },
  links: guides.map(guide => ({ ...guide, type: 'main', on: 'menu', active: 'nested-url' })),
  githubUrl: repository,
})
