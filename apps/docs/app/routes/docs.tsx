import { use } from 'react'
import { useFumadocsLoader } from 'fumadocs-core/source/client'
import { DocsLayout } from 'fumadocs-ui/layouts/notebook'
import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from 'fumadocs-ui/layouts/notebook/page'
import components from 'fumadocs-ui/mdx'
import { baseOptions, Guides } from '../layout.tsx'
import { Picture } from '../picture.tsx'
import { docsRoute, markdownUrl, repository, siteName } from '../site.ts'
import { clientPage, findPage, sourceOf } from '../source.ts'
import { VersionBanner, VersionMenu } from '../version-menu.tsx'
import { editionOf, versions, type Version } from '../versions.ts'
import type { Route } from './+types/docs'

export async function loader({ params }: Route.LoaderArgs) {
  const found = findPage(`${docsRoute}/${params['*']}`)
  if (!found) throw new Response('Not found', { status: 404 })
  const { version, source, page } = found
  return {
    version,
    // The same page in each version of the guide, or the start of the guide where a version doesn't have it.
    links: versions[version.guide].map(version => ({ version, url: sourceOf(editionOf(version)).getPage(page.slugs)?.url ?? version.url })),
    path: page.path,
    url: page.url,
    title: page.data.title,
    description: page.data.description,
    pageTree: await source.serializePageTree({
      ...source.getPageTree(),
      // The sidebar keeps the tree it has until the id changes.
      $id: editionOf(version).name,
    }),
  }
}

const action = 'rounded-[0.5625rem] bg-transparent'

type PageProps = { version: Version; path: string; url: string; title: string; description?: string }

function Content({ version, path, url, title, description }: PageProps) {
  const page = clientPage(version, path)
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
      {!version.isDefault && <meta name="robots" content="noindex" />}
      <header className="flex flex-wrap items-end justify-between gap-5 border-b px-4 pt-7 pb-6 md:px-10">
        <div>
          <DocsTitle className="text-2xl leading-7 font-normal">{title}</DocsTitle>
          <DocsDescription className="mt-1.5 mb-0 text-[0.9375rem]">{description}</DocsDescription>
        </div>
        <div className="flex items-center gap-2">
          <MarkdownCopyButton markdownUrl={markdownUrl(url)} className={action} />
          <ViewOptionsPopover markdownUrl={markdownUrl(url)} githubUrl={`${repository}/blob/${version.tag ?? 'main'}/apps/docs/content/${path}`} className={action} />
        </div>
      </header>
      <DocsBody><Body components={{ ...components, Picture }} /></DocsBody>
    </DocsPage>
  )
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  const { pageTree, links, ...page } = useFumadocsLoader(loaderData)
  const options = baseOptions(page.url)
  return <>
    <VersionBanner current={page.version} links={links} />
    <DocsLayout {...options} tree={pageTree} tabs={false} nav={{ ...options.nav, mode: 'top', children: <Guides className="max-lg:hidden" /> }}
      containerProps={{ className: '[--fd-layout-width:100vw]' }}
      sidebar={{ collapsible: false, banner: links.length > 1 && <VersionMenu current={page.version} links={links} />, className: 'border-e bg-shell', components: { Separator: ({ item }) => <p className="eyebrow mt-6 mb-1.5 px-2">{item.name}</p> } }}>
      <Content {...page} />
    </DocsLayout>
  </>
}
