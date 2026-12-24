import Link from 'fumadocs-core/link'
import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { baseOptions, Guides } from '../layout.tsx'

export const meta = () => [
  { title: 'Haku documentation' },
  { name: 'description', content: 'How to run Haku at home, and how to build extensions for it.' },
]

const action = 'inline-flex h-9 items-center rounded-[0.625rem] px-3.5 text-sm font-medium transition-colors'

// Both themes' pictures are on the page. Lazy loading keeps the hidden one from downloading.
const picture = {
  width: 2376, height: 696, loading: 'lazy' as const,
  alt: 'Haku widgets on a green background: a clock, a calendar, the weather, bus arrivals, news, music, films, lights, air conditioning, energy use and servers',
}

export default function Home() {
  const options = baseOptions()
  return (
    <HomeLayout {...options} nav={{ ...options.nav, children: <Guides className="max-sm:hidden" /> }} className="[--fd-layout-width:100%]">
      <div className="flex flex-col items-center px-4 pt-16 text-center md:pt-20">
        <h1 className="text-4xl tracking-tight text-balance md:text-5xl">Haku documentation</h1>
        <p className="mt-4 max-w-xl text-lg text-balance text-fd-muted-foreground">Self-hosted smart displays for your home, with widgets you can build yourself.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link href="/docs/use/install" className={`${action} bg-cta text-cta-foreground hover:bg-cta-hover`}>Install Haku</Link>
          <Link href="/docs/extend/make-an-extension" className={`${action} border hover:bg-fd-accent`}>Build an extension</Link>
        </div>
      </div>
      <div className="mt-14 border-y md:mt-16">
        <img src="/displays-dark.webp" {...picture} className="hidden h-174 w-full object-cover dark:block" />
        <img src="/displays-light.webp" {...picture} className="h-174 w-full object-cover dark:hidden" />
      </div>
      <p className="mx-auto max-w-3xl px-4 py-6 text-center text-xs text-balance text-fd-muted-foreground [&_a]:underline [&_a]:underline-offset-2">
        Film posters © Blender Foundation, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a> and <a href="https://creativecommons.org/licenses/by/4.0/">4.0</a>.
        Photos by <a href="https://unsplash.com/@vidarnm">Vidar Nordli-Mathisen</a> and <a href="https://unsplash.com/@intricateexplorer">Intricate Explorer</a>.
        Music from the <a href="https://opengoldbergvariations.org/">Open Goldberg Variations</a>.
      </p>
    </HomeLayout>
  )
}
