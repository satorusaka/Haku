import { use } from 'react'
import { useFumadocsLoader } from 'fumadocs-core/source/client'
import { DocsLayout } from 'fumadocs-ui/layouts/notebook'
import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/notebook/page'
import components from 'fumadocs-ui/mdx'
import { baseOptions, Guides } from '../layout.tsx'
import { markdownUrl, repository, siteName } from '../site.ts'
import { docsClient, source } from '../source.ts'
import type { Route } from './+types/docs'

export async function loader({ params }: Route.LoaderArgs) {
  const page = source.getPage(params['*'].split('/').filter(Boolean))
  if (!page) throw new Response('Not found', { status: 404 })
  return {
    path: page.path,
    url: page.url,
    title: page.data.title,
    description: page.data.description,
    pageTree: await source.serializePageTree(source.getPageTree()),
  }
}

const action = 'rounded-[0.5625rem] bg-transparent'

type PageProps = { path: string; url: string; title: string; description?: string }

function Content({ path, url, title, description }: PageProps) {
  const page = docsClient.getPage(path)
  if (!page) throw Error(`Unknown page: ${path}`)
  const { toc } = use(page.load())
  const Body = page.body
  return (
    <DocsPage toc={toc} breadcrumb={{ enabled: false }}
      className="gap-0 p-0 *:max-w-none md:p-0 xl:p-0"
      tableOfContent={{ container: { className: 'border-s px-6 pt-7 [&>h3]:eyebrow [&>h3>svg]:hidden' } }}
      footer={{ className: 'mt-auto gap-0 border-y *:rounded-none *:border-0 *:p-4 md:*:px-10 md:*:py-5 [&>a+a]:border-s @max-lg:[&>a+a]:border-s-0 @max-lg:[&>a+a]:border-t' }}>
      <title>{`${title} · ${siteName}`}</title>
      <meta name="description" content={description} />
      <header className="flex flex-wrap items-end justify-between gap-5 border-b px-4 pt-7 pb-6 md:px-10">
        <div>
          <DocsTitle className="text-2xl leading-7 font-normal">{title}</DocsTitle>
          <DocsDescription className="mt-1.5 mb-0 text-[0.9375rem]">{description}</DocsDescription>
        </div>
        <div className="flex items-center gap-2">
          <MarkdownCopyButton markdownUrl={markdownUrl(url)} className={action} />
          <ViewOptionsPopover markdownUrl={markdownUrl(url)} githubUrl={`${repository}/blob/main/apps/docs/content/${path}`} className={action} />
        </div>
      </header>
      <DocsBody><Body components={components} /></DocsBody>
    </DocsPage>
  )
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { pageTree, ...page } = useFumadocsLoader(loaderData)
  const options = baseOptions()
  return (
    <DocsLayout {...options} tree={pageTree} tabs={false} nav={{ ...options.nav, mode: 'top', children: <Guides className="max-lg:hidden" /> }}
      containerProps={{ className: '[--fd-layout-width:100vw]' }}
      sidebar={{ collapsible: false, className: 'border-e bg-shell', components: { Separator: ({ item }) => <p className="eyebrow mt-6 mb-1.5 px-2">{item.name}</p> } }}>
      <Content {...page} />
    </DocsLayout>
  )
}
