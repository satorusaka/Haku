import Link from 'fumadocs-core/link'
import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { baseOptions, Guides } from '../layout.tsx'

export const meta = () => [
  { title: 'Haku documentation' },
  { name: 'description', content: 'How to run Haku at home, and how to build extensions for it.' },
]

const action = 'inline-flex h-9 items-center rounded-[0.625rem] px-3.5 text-sm font-medium transition-colors'

export default function Home() {
  const options = baseOptions()
  return (
    <HomeLayout {...options} nav={{ ...options.nav, children: <Guides className="max-sm:hidden" /> }} className="[--fd-layout-width:100%]">
      <div className="flex flex-col items-center px-4 pt-16 text-center md:pt-20">
        <h1 className="text-4xl tracking-tight text-balance md:text-5xl">Haku documentation</h1>
        <p className="mt-4 max-w-xl text-lg text-balance text-fd-muted-foreground">Turn the screens around your home into displays, and build your own widgets for them.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link href="/docs/use/install" className={`${action} bg-cta text-cta-foreground hover:bg-cta-hover`}>Install Haku</Link>
          <Link href="/docs/extend/make-an-extension" className={`${action} border hover:bg-fd-accent`}>Build an extension</Link>
        </div>
      </div>
      <div className="mt-14 flex justify-center px-4 pb-16 md:mt-16">
        <img src="/display.webp" width={1320} height={778} className="h-auto w-full max-w-[48.75rem]"
          alt="A display with a calendar, a clock, the weather, music, and controls for the air conditioner, a fan and a lamp" />
      </div>
    </HomeLayout>
  )
}
