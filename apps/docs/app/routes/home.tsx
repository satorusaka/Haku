import { Card, Cards } from 'fumadocs-ui/components/card'
import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { baseOptions } from '../layout.tsx'

export const meta = () => [
  { title: 'Haku documentation' },
  { name: 'description', content: 'How to run Haku at home, and how to build extensions for it.' },
]

export default function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-16">
        <h1 className="mb-2 text-3xl font-semibold">Haku documentation</h1>
        <p className="mb-8 text-fd-muted-foreground">Haku is a self-hosted platform for smart displays and dashboards.</p>
        <Cards>
          <Card title="Use Haku" href="/docs/use">Install it, keep it up to date and back it up.</Card>
          <Card title="Build extensions" href="/docs/extend">Make widgets and connect services with haku-sdk.</Card>
        </Cards>
      </div>
    </HomeLayout>
  )
}
