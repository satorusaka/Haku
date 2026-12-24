import { use } from 'react'
import { useFumadocsLoader } from 'fumadocs-core/source/client'
import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/docs/page'
import components from 'fumadocs-ui/mdx'
import { baseOptions } from '../layout.tsx'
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

type PageProps = { path: string; url: string; title: string; description?: string }

function Content({ path, url, title, description }: PageProps) {
  const page = docsClient.getPage(path)
  if (!page) throw Error(`Unknown page: ${path}`)
  const { toc } = use(page.load())
  const Body = page.body
  return (
    <DocsPage toc={toc}>
      <title>{`${title} · ${siteName}`}</title>
      <meta name="description" content={description} />
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <div className="-mt-4 flex items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl(url)} />
        <ViewOptionsPopover markdownUrl={markdownUrl(url)} githubUrl={`${repository}/blob/main/apps/docs/content/${path}`} />
      </div>
      <DocsBody><Body components={components} /></DocsBody>
    </DocsPage>
  )
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { pageTree, ...page } = useFumadocsLoader(loaderData)
  return <DocsLayout {...baseOptions()} tree={pageTree}><Content {...page} /></DocsLayout>
}
